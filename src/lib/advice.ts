// Plain-English advice from a receipt. Pure: no I/O.
import type { MevCheck } from "./sandwich";
import type { MeasuredSwap } from "./types";

export interface Tip {
  /** Dollars at stake, used to rank tips. */
  usd: number;
  /** Higher ranks first regardless of dollars (sandwiches: money a bot took). */
  priority?: number;
  text: string;
}

const MIN_FILLS_PER_VENUE = 2;
const MIN_VENUE_SAVING_USD = 1;
const counted = (s: MeasuredSwap) => s.status === "measured" && s.confidence !== "low";
/** Quote assets go last in a pair label: "SOL↔USDC", "PUNCH↔SOL". */
const QUOTE_RANK: Record<string, number> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 3, // USDC
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 3, // USDT
  So11111111111111111111111111111111111111112: 2, // SOL
};
const pairKey = (a = "", b = "") => [a, b].sort((x, y) => (QUOTE_RANK[x] ?? 0) - (QUOTE_RANK[y] ?? 0) || x.localeCompare(y)).join("|");
const fmtUsd = (n: number) => `$${Math.abs(n) >= 100 ? n.toFixed(0) : n.toFixed(2)}`;
const fmtBps = (n: number) => `${n.toFixed(n >= 100 ? 0 : 1)} bps`;

/** At most `max` tips, the most money at stake first. `sym` maps a mint to a display symbol. */
export function adviseReceipt(
  swaps: MeasuredSwap[],
  mev: Record<string, MevCheck>,
  sym: (mint?: string) => string,
  max = 3,
): Tip[] {
  const fills = swaps.filter(counted);
  if (!fills.length) return [];
  const tips: Tip[] = [];
  const pair = (s: MeasuredSwap) => `${sym(s.tokenIn)}→${sym(s.tokenOut)}`;
  const positiveCost = fills.reduce((a, s) => a + Math.max(0, s.costUsd!), 0);
  const volume = fills.reduce((a, s) => a + s.valueInUsd!, 0);
  const totalBps = volume > 0 ? (fills.reduce((a, s) => a + s.costUsd!, 0) / volume) * 1e4 : 0;

  // 1. Sandwiches: money that went to a bot.
  const hit = fills.filter((s) => mev[s.txHash]?.verdict === "sandwiched");
  if (hit.length) {
    const lost = hit.reduce((a, s) => a + Math.max(0, s.costUsd!), 0);
    tips.push({
      usd: lost,
      priority: 1,
      text: `${hit.length} fill${hit.length > 1 ? "s were" : " was"} sandwiched by a bot (${fmtUsd(lost)} total cost on those trades). Turn on MEV protection in your wallet or aggregator, and set slippage tolerance close to the price impact you're quoted, not 5–10%.`,
    });
  }

  // 2. One fill dominating the cost: price impact from size in a thin pool.
  const worst = [...fills].sort((a, b) => b.costUsd! - a.costUsd!)[0];
  if (worst.costUsd! > 0 && positiveCost > 0 && worst.costUsd! / positiveCost >= 0.4 && worst.costBps! >= 100 && mev[worst.txHash]?.verdict !== "sandwiched") {
    const share = Math.round((worst.costUsd! / positiveCost) * 100);
    const clean = mev[worst.txHash]?.verdict === "clean" ? " It wasn't a sandwich: no bot traded around it." : "";
    tips.push({
      usd: worst.costUsd!,
      text: `One trade, ${pair(worst)} on ${worst.dexes.join(" + ")} at ${fmtBps(worst.costBps!)}, was ${share}% of your hidden cost.${clean} That's price impact from a large order in a thin pool: split orders like it into smaller pieces, or use a limit order.`,
    });
  }

  // 3. Same pair, different venues: the only fair venue comparison.
  const groups = new Map<string, Map<string, { vol: number; cost: number; n: number }>>();
  for (const s of fills) {
    const key = pairKey(s.tokenIn, s.tokenOut);
    const venue = s.dexes.join(" + ");
    const g = groups.get(key) ?? new Map();
    const v = g.get(venue) ?? { vol: 0, cost: 0, n: 0 };
    v.vol += s.valueInUsd!;
    v.cost += s.costUsd!;
    v.n += 1;
    g.set(venue, v);
    groups.set(key, g);
  }
  for (const [key, g] of groups) {
    // One fill is luck, not a venue's rate: need repeat trades on both sides of the comparison.
    const venues = [...g.entries()]
      .filter(([, v]) => v.n >= MIN_FILLS_PER_VENUE)
      .map(([venue, v]) => ({ venue, ...v, bps: Math.max(0, (v.cost / v.vol) * 1e4) }))
      .sort((a, b) => a.bps - b.bps);
    if (venues.length < 2) continue;
    const best = venues[0];
    const worstV = venues[venues.length - 1];
    const gap = worstV.bps - best.bps;
    const saved = (gap / 1e4) * worstV.vol;
    if (gap < 5 || saved < MIN_VENUE_SAVING_USD) continue;
    const [a, b] = key.split("|");
    tips.push({
      usd: saved,
      text: `On ${sym(a)}↔${sym(b)}, your ${worstV.venue} fills cost ${fmtBps(worstV.bps)} vs ${fmtBps(best.bps)} on ${best.venue}. At the cheaper venue's rate, those ${worstV.n} trades would have cost ~${fmtUsd(saved)} less.`,
    });
  }

  // 4. Expensive tail: fills above 1%.
  const tail = fills.filter((s) => s.costBps! >= 100);
  const tailCost = tail.reduce((a, s) => a + s.costUsd!, 0);
  if (tail.length >= 2 && positiveCost > 0 && tailCost / positiveCost >= 0.5) {
    tips.push({
      usd: tailCost * 0.9,
      text: `${Math.round((tailCost / positiveCost) * 100)}% of your hidden cost came from ${tail.length} trades that each cost over 1%. Check the price impact your wallet shows before confirming trades like these.`,
    });
  }

  tips.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || b.usd - a.usd);
  if (!tips.length && totalBps < 15) {
    tips.push({ usd: 0, text: `Your execution is tight: ${fmtBps(totalBps)} is about what LP fees alone cost. Nothing to fix here.` });
  }
  return tips.slice(0, max);
}
