import { describe, expect, it } from "vitest";
import fixture from "./fixtures/wallet-trades-5vfC.json";
import {
  confidenceOf,
  foldTransaction,
  groupSwaps,
  measureSwap,
  parseLeg,
  summarize,
  type RawWalletTrade,
} from "../engine";
import type { PriceOracle, RefPrice, TradeLeg } from "../types";

const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

const legs = (fixture as { data: RawWalletTrade[] }).data.map(parseLeg);

function leg(p: Partial<TradeLeg>): TradeLeg {
  return {
    txHash: "tx1",
    timestamp: 1_794_467_428,
    blockNumber: 1,
    poolAddress: "poolA",
    dex: "orca",
    fromToken: SOL,
    toToken: USDC,
    fromAmount: 1,
    toAmount: 1,
    volumeUsd: 0,
    ...p,
  };
}

function ref(priceUsd: number, extra: Partial<RefPrice> = {}): RefPrice {
  return {
    priceUsd,
    poolAddress: "refPool",
    poolName: "REF",
    dex: "raydium-clmm",
    candleClose: 1_794_467_428,
    resolution: "1s",
    stalenessSec: 0,
    ...extra,
  };
}

function fixedOracle(prices: Record<string, RefPrice | null>): PriceOracle & { calls: [string, number, string[]][] } {
  const calls: [string, number, string[]][] = [];
  return {
    calls,
    async usdPriceBefore(token, ts, exclude) {
      calls.push([token, ts, exclude]);
      return prices[token] ?? null;
    },
  };
}

describe("parseLeg", () => {
  it("parses the real Orca SOL->USDC fill", () => {
    const l = legs.find((x) => x.txHash.startsWith("3sqT6V7X"))!;
    expect(l.fromToken).toBe(SOL);
    expect(l.toToken).toBe(USDC);
    expect(l.fromAmount).toBeCloseTo(2.001785749, 9);
    expect(l.toAmount).toBeCloseTo(165.502097, 6);
    expect(l.timestamp).toBe(Date.UTC(2026, 10, 12, 7, 10, 28) / 1000);
    expect(l.poolAddress).toBe("Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE");
  });
});

describe("foldTransaction", () => {
  it("single leg stays a single swap", () => {
    const s = foldTransaction([leg({ fromAmount: 2, toAmount: 160 })]);
    expect(s).toMatchObject({ shape: "single", tokenIn: SOL, tokenOut: USDC, amountIn: 2, amountOut: 160 });
  });

  it("collapses a route through an intermediate token", () => {
    const s = foldTransaction([
      leg({ blockNumber: 1, fromToken: BONK, toToken: SOL, fromAmount: 1e6, toAmount: 0.25, poolAddress: "p1" }),
      leg({ blockNumber: 1, fromToken: SOL, toToken: USDC, fromAmount: 0.25, toAmount: 20.5, poolAddress: "p2", dex: "raydium" }),
    ]);
    expect(s).toMatchObject({ shape: "multi-hop", tokenIn: BONK, tokenOut: USDC, amountIn: 1e6, amountOut: 20.5 });
    expect(s.pools).toEqual(["p1", "p2"]);
    expect(s.dexes).toEqual(["orca", "raydium"]);
  });

  it("orders legs along the route even when the API lists them backwards", () => {
    const s = foldTransaction([
      leg({ fromToken: SOL, toToken: USDC, fromAmount: 0.25, toAmount: 20, poolAddress: "p2" }),
      leg({ fromToken: BONK, toToken: SOL, fromAmount: 1e6, toAmount: 0.25, poolAddress: "p1" }),
    ]);
    expect(s.legs.map((l) => l.poolAddress)).toEqual(["p1", "p2"]);
  });

  it("sums a split route (same pair, two pools)", () => {
    const s = foldTransaction([
      leg({ fromAmount: 1, toAmount: 80, poolAddress: "p1" }),
      leg({ fromAmount: 1, toAmount: 79, poolAddress: "p2" }),
    ]);
    expect(s).toMatchObject({ shape: "multi-hop", amountIn: 2, amountOut: 159 });
  });

  it("flags an arbitrage cycle as complex instead of measuring it", () => {
    const s = foldTransaction([
      leg({ fromToken: SOL, toToken: USDC, fromAmount: 1, toAmount: 80 }),
      leg({ fromToken: USDC, toToken: SOL, fromAmount: 80, toAmount: 1.01 }),
    ]);
    expect(s.shape).toBe("complex");
    expect(s.complexReason).toMatch(/only received/);
  });

  it("treats float dust on the intermediate as zero", () => {
    const s = foldTransaction([
      leg({ fromToken: BONK, toToken: SOL, fromAmount: 5, toAmount: 0.1 + 0.2 }),
      leg({ fromToken: SOL, toToken: USDC, fromAmount: 0.3, toAmount: 24 }),
    ]);
    expect(s.shape).toBe("multi-hop");
  });
});

describe("groupSwaps on real data", () => {
  const swaps = groupSwaps(legs);
  it("groups every leg exactly once", () => {
    expect(swaps.reduce((n, s) => n + s.legs.length, 0)).toBe(legs.length);
    expect(new Set(swaps.map((s) => s.txHash)).size).toBe(swaps.length);
  });
  it("is sorted newest first", () => {
    for (let i = 1; i < swaps.length; i++) expect(swaps[i - 1].timestamp).toBeGreaterThanOrEqual(swaps[i].timestamp);
  });
  it("finds the Orca fill as its own single swap", () => {
    const s = swaps.find((x) => x.txHash.startsWith("3sqT6V7X"))!;
    expect(s.shape).toBe("single");
  });
});

describe("measureSwap", () => {
  // Hand-checked against live CoinGecko data: Raydium CLMM SOL/USDC 1s candle closing at
  // 07:10:28 had close 82.72945898; the wallet sold 2.001785749 SOL for 165.502097 USDC.
  const orca = foldTransaction([legs.find((x) => x.txHash.startsWith("3sqT6V7X"))!]);

  it("prices the real fill against the reference", async () => {
    const oracle = fixedOracle({ [SOL]: ref(82.72945898239291), [USDC]: ref(1.0) });
    const m = await measureSwap(orca, oracle);
    expect(m.status).toBe("measured");
    // value in  = 2.001785749 * 82.72945898 = 165.6066...
    expect(m.valueInUsd).toBeCloseTo(2.001785749 * 82.72945898239291, 9);
    expect(m.valueOutUsd).toBeCloseTo(165.502097, 9);
    expect(m.costUsd).toBeCloseTo(0.1045, 3);
    expect(m.costBps).toBeCloseTo(6.31, 1);
    expect(m.confidence).toBe("high");
  });

  it("excludes the trade's own pools from the reference lookup", async () => {
    const oracle = fixedOracle({ [SOL]: ref(80), [USDC]: ref(1) });
    await measureSwap(orca, oracle);
    for (const [, ts, exclude] of oracle.calls) {
      expect(ts).toBe(orca.timestamp);
      expect(exclude).toEqual(["Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE"]);
    }
  });

  it("reports price improvement as negative cost", async () => {
    const s = foldTransaction([leg({ fromAmount: 1, toAmount: 101 })]);
    const m = await measureSwap(s, fixedOracle({ [SOL]: ref(100), [USDC]: ref(1) }));
    expect(m.costUsd).toBeCloseTo(-1, 9);
    expect(m.costBps).toBeCloseTo(-100, 6);
  });

  it("uses both reference prices, not an assumed $1 stablecoin", async () => {
    const s = foldTransaction([leg({ fromAmount: 1, toAmount: 100 })]);
    const m = await measureSwap(s, fixedOracle({ [SOL]: ref(100), [USDC]: ref(0.99) }));
    // received 100 USDC worth $99 for $100 of SOL
    expect(m.costUsd).toBeCloseTo(1, 9);
    expect(m.expectedOut).toBeCloseTo(100 / 0.99, 9);
  });

  it("flags a multi-hop that beats the market by >50 bps as likely arbitrage", async () => {
    const s = foldTransaction([
      leg({ fromToken: BONK, toToken: SOL, fromAmount: 1, toAmount: 0.01, poolAddress: "p1" }),
      leg({ fromToken: SOL, toToken: USDC, fromAmount: 0.01, toAmount: 1.02, poolAddress: "p2" }),
    ]);
    const m = await measureSwap(s, fixedOracle({ [BONK]: ref(1), [USDC]: ref(1) }));
    expect(m.costBps).toBeCloseTo(-200, 6);
    expect(m.confidence).toBe("low");
    expect(m.note).toMatch(/arbitrage/);
  });

  it("does not count a big gap measured against a stale reference", async () => {
    const s = foldTransaction([leg({ fromAmount: 22, toAmount: 1000 })]);
    const stale = await measureSwap(s, fixedOracle({ [SOL]: ref(100), [USDC]: ref(1.2, { resolution: "1m", stalenessSec: 99 }) }));
    expect(stale.costBps).toBeGreaterThan(4000);
    expect(stale.confidence).toBe("low");
    expect(stale.note).toMatch(/price movement/);
    // the same gap against fresh 1s references is real slippage and stays counted
    const fresh = await measureSwap(s, fixedOracle({ [SOL]: ref(100), [USDC]: ref(1.2, { stalenessSec: 2 }) }));
    expect(fresh.confidence).toBe("high");
  });

  it("refuses to guess when a reference is missing", async () => {
    const m = await measureSwap(orca, fixedOracle({ [SOL]: ref(80), [USDC]: null }));
    expect(m.status).toBe("no-reference");
    expect(m.costUsd).toBeUndefined();
    expect(m.note).toMatch(/output/);
  });

  it("does not price complex transactions", async () => {
    const s = foldTransaction([
      leg({ fromToken: SOL, toToken: USDC, fromAmount: 1, toAmount: 80 }),
      leg({ fromToken: USDC, toToken: SOL, fromAmount: 80, toAmount: 1.01 }),
    ]);
    const oracle = fixedOracle({});
    const m = await measureSwap(s, oracle);
    expect(m.status).toBe("complex");
    expect(oracle.calls).toHaveLength(0);
  });
});

describe("confidenceOf", () => {
  it("high only for fresh 1s candles on both sides", () => {
    expect(confidenceOf([ref(1), ref(1, { stalenessSec: 30 })])).toBe("high");
    expect(confidenceOf([ref(1), ref(1, { stalenessSec: 31 })])).toBe("medium");
    expect(confidenceOf([ref(1), ref(1, { resolution: "1m", stalenessSec: 5 })])).toBe("medium");
    expect(confidenceOf([ref(1), ref(1, { stalenessSec: 301 })])).toBe("low");
  });

  it("caps same-pool (pre-trade) references at medium", () => {
    expect(confidenceOf([ref(1), ref(1, { samePool: true })])).toBe("medium");
    expect(confidenceOf([ref(1), ref(1, { samePool: true, stalenessSec: 400 })])).toBe("low");
  });
});

describe("summarize", () => {
  it("totals only high/medium measured swaps and weights bps by volume", async () => {
    const a = await measureSwap(foldTransaction([leg({ txHash: "a", fromAmount: 1, toAmount: 99 })]), fixedOracle({ [SOL]: ref(100), [USDC]: ref(1) }));
    const b = await measureSwap(
      foldTransaction([leg({ txHash: "b", fromAmount: 9, toAmount: 891, dex: "raydium" })]),
      fixedOracle({ [SOL]: ref(100), [USDC]: ref(1) }),
    );
    const low = await measureSwap(
      foldTransaction([leg({ txHash: "c", fromAmount: 1, toAmount: 50 })]),
      fixedOracle({ [SOL]: ref(100, { stalenessSec: 999 }), [USDC]: ref(1) }),
    );
    const t = summarize([a, b, low]);
    expect(t.swapsMeasured).toBe(2);
    expect(t.swapsExcluded).toBe(1);
    expect(t.volumeUsd).toBeCloseTo(1000, 9);
    expect(t.costUsd).toBeCloseTo(10, 9);
    expect(t.costBps).toBeCloseTo(100, 9);
    expect(t.worst[0].txHash).toBe("b");
    expect(t.byDex.map((d) => d.dex)).toEqual(["raydium", "orca"]);
  });
});
