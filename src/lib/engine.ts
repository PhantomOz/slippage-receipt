import type {
  Confidence,
  MeasuredSwap,
  PriceOracle,
  ReportTotals,
  Swap,
  TradeLeg,
} from "./types";

/** Raw leg shape from GET /onchain/networks/{network}/wallets/{address}/trades. */
export interface RawWalletTrade {
  attributes: {
    pool_address: string;
    pool_dex: string;
    block_number: number;
    block_timestamp: string;
    tx_hash: string;
    from_token_address: string;
    to_token_address: string;
    from_token_amount: string;
    to_token_amount: string;
    volume_in_usd: string;
    is_anomalous?: boolean;
  };
}

export function parseLeg(raw: RawWalletTrade): TradeLeg {
  const a = raw.attributes;
  return {
    txHash: a.tx_hash,
    timestamp: Math.floor(Date.parse(a.block_timestamp) / 1000),
    blockNumber: a.block_number,
    poolAddress: a.pool_address,
    dex: a.pool_dex,
    fromToken: a.from_token_address,
    toToken: a.to_token_address,
    fromAmount: Number(a.from_token_amount),
    toAmount: Number(a.to_token_amount),
    volumeUsd: Number(a.volume_in_usd),
  };
}

/** Relative tolerance under which an intermediate token's net flow counts as zero (route hop). */
const NET_ZERO_REL = 1e-6;

/**
 * Fold the legs of one transaction into a net trade. Intermediate tokens of a route
 * (A->B, B->C) cancel out; what remains must be exactly one token spent and one received.
 */
export function foldTransaction(legs: TradeLeg[]): Swap {
  const sorted = [...legs].sort((x, y) => x.blockNumber - y.blockNumber);
  const net = new Map<string, number>();
  const gross = new Map<string, number>();
  for (const l of sorted) {
    net.set(l.fromToken, (net.get(l.fromToken) ?? 0) - l.fromAmount);
    net.set(l.toToken, (net.get(l.toToken) ?? 0) + l.toAmount);
    gross.set(l.fromToken, Math.max(gross.get(l.fromToken) ?? 0, l.fromAmount));
    gross.set(l.toToken, Math.max(gross.get(l.toToken) ?? 0, l.toAmount));
  }
  const spent: [string, number][] = [];
  const received: [string, number][] = [];
  for (const [token, n] of net) {
    if (Math.abs(n) <= NET_ZERO_REL * (gross.get(token) ?? 0)) continue;
    (n < 0 ? spent : received).push([token, n]);
  }

  const base: Swap = {
    txHash: sorted[0].txHash,
    timestamp: sorted[0].timestamp,
    blockNumber: sorted[0].blockNumber,
    legs: sorted,
    shape: "complex",
    pools: [...new Set(sorted.map((l) => l.poolAddress))],
    dexes: [...new Set(sorted.map((l) => l.dex))],
  };

  if (spent.length === 1 && received.length === 1) {
    return {
      ...base,
      legs: routeOrder(sorted, spent[0][0]),
      shape: sorted.length === 1 ? "single" : "multi-hop",
      tokenIn: spent[0][0],
      amountIn: -spent[0][1],
      tokenOut: received[0][0],
      amountOut: received[0][1],
    };
  }
  let complexReason: string;
  if (spent.length === 0 && received.length > 0) complexReason = "cycle: tokens only received (arbitrage loop)";
  else if (received.length === 0 && spent.length > 0) complexReason = "cycle: tokens only spent";
  else if (spent.length === 0 && received.length === 0) complexReason = "legs net to zero";
  else complexReason = `${spent.length} tokens in, ${received.length} tokens out`;
  return { ...base, complexReason };
}

/** Order legs along the route starting from the input token (legs in one tx share a block). */
function routeOrder(legs: TradeLeg[], tokenIn: string): TradeLeg[] {
  const left = [...legs];
  const out: TradeLeg[] = [];
  let frontier = new Set([tokenIn]);
  while (left.length) {
    const next = left.filter((l) => frontier.has(l.fromToken));
    if (!next.length) break;
    out.push(...next);
    for (const l of next) left.splice(left.indexOf(l), 1);
    frontier = new Set(next.map((l) => l.toToken));
  }
  return [...out, ...left];
}

export function groupSwaps(legs: TradeLeg[]): Swap[] {
  const byTx = new Map<string, TradeLeg[]>();
  for (const l of legs) {
    const g = byTx.get(l.txHash);
    if (g) g.push(l);
    else byTx.set(l.txHash, [l]);
  }
  return [...byTx.values()].map(foldTransaction).sort((a, b) => b.timestamp - a.timestamp);
}

/** Staleness limits (seconds) for each confidence tier. */
export const HIGH_MAX_STALENESS = 30;
export const MEDIUM_MAX_STALENESS = 300;

export function confidenceOf(
  refs: { resolution: "1s" | "1m"; stalenessSec: number; samePool?: boolean }[],
): Confidence {
  const worst = Math.max(...refs.map((r) => r.stalenessSec));
  const independent = refs.every((r) => !r.samePool);
  if (independent && refs.every((r) => r.resolution === "1s") && worst <= HIGH_MAX_STALENESS) return "high";
  if (worst <= MEDIUM_MAX_STALENESS) return "medium";
  return "low";
}

/**
 * Price one swap against the market immediately before it.
 *
 * cost = value of what was given up - value of what was received, both at the reference
 * USD prices. It includes LP fees, price impact, routing loss and any MEV around the fill.
 */
export async function measureSwap(swap: Swap, oracle: PriceOracle): Promise<MeasuredSwap> {
  if (swap.shape === "complex") return { ...swap, status: "complex", note: swap.complexReason };

  const [refIn, refOut] = await Promise.all([
    oracle.usdPriceBefore(swap.tokenIn!, swap.timestamp, swap.pools),
    oracle.usdPriceBefore(swap.tokenOut!, swap.timestamp, swap.pools),
  ]);
  if (!refIn || !refOut) {
    const missing = [!refIn && "input", !refOut && "output"].filter(Boolean).join(" and ");
    return {
      ...swap,
      status: "no-reference",
      refIn: refIn ?? undefined,
      refOut: refOut ?? undefined,
      note: `no independent reference price for the ${missing} token`,
    };
  }

  const valueInUsd = swap.amountIn! * refIn.priceUsd;
  const valueOutUsd = swap.amountOut! * refOut.priceUsd;
  const costUsd = valueInUsd - valueOutUsd;
  const costBps = valueInUsd > 0 ? (costUsd / valueInUsd) * 1e4 : 0;
  const measured: MeasuredSwap = {
    ...swap,
    status: "measured",
    refIn,
    refOut,
    valueInUsd,
    valueOutUsd,
    expectedOut: valueInUsd / refOut.priceUsd,
    costUsd,
    costBps,
    confidence: confidenceOf([refIn, refOut]),
  };
  // With a stale reference, a large gap is more likely the market moving than slippage.
  const stalest = Math.max(refIn.stalenessSec, refOut.stalenessSec);
  if (stalest > HIGH_MAX_STALENESS && Math.abs(costBps) > VOLATILE_GAP_BPS) {
    measured.confidence = "low";
    measured.note = `reference is ${stalest}s old and the gap is ${Math.abs(costBps).toFixed(0)} bps: can't separate slippage from price movement`;
    return measured;
  }
  // A route that beats the market by this much is almost always an arbitrage leg bundled into
  // the trade, not execution quality. Keep it visible but out of the totals.
  if (swap.shape === "multi-hop" && costBps < -ARB_IMPROVEMENT_BPS) {
    measured.confidence = "low";
    measured.note = `beats market by ${(-costBps).toFixed(0)} bps on a multi-hop route: likely bundled arbitrage`;
  }
  return measured;
}

export const ARB_IMPROVEMENT_BPS = 50;
export const VOLATILE_GAP_BPS = 200;

/** Totals count only measured swaps with high or medium confidence. */
export function summarize(swaps: MeasuredSwap[], worstN = 5): ReportTotals {
  const counted = swaps.filter((s) => s.status === "measured" && s.confidence !== "low");
  const volumeUsd = sum(counted.map((s) => s.valueInUsd!));
  const costUsd = sum(counted.map((s) => s.costUsd!));

  const dexMap = new Map<string, { swaps: number; volumeUsd: number; costUsd: number }>();
  for (const s of counted) {
    const key = s.dexes.join(" + ");
    const d = dexMap.get(key) ?? { swaps: 0, volumeUsd: 0, costUsd: 0 };
    d.swaps += 1;
    d.volumeUsd += s.valueInUsd!;
    d.costUsd += s.costUsd!;
    dexMap.set(key, d);
  }

  return {
    swapsMeasured: counted.length,
    swapsExcluded: swaps.length - counted.length,
    volumeUsd,
    costUsd,
    costBps: volumeUsd > 0 ? (costUsd / volumeUsd) * 1e4 : 0,
    worst: [...counted].sort((a, b) => b.costUsd! - a.costUsd!).slice(0, worstN),
    byDex: [...dexMap.entries()]
      .map(([dex, d]) => ({ dex, ...d, costBps: d.volumeUsd > 0 ? (d.costUsd / d.volumeUsd) * 1e4 : 0 }))
      .sort((a, b) => b.costUsd - a.costUsd),
  };
}

function sum(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0);
}
