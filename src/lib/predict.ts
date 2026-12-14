// Pre-trade cost prediction: pure maths over a route quote and market prices. No I/O.

export const SIZE_FRACTIONS = [0.25, 0.5, 1, 2] as const;

export interface QuotePoint {
  /** Multiple of the size the user asked about. */
  fraction: number;
  amountIn: number;
  amountOut: number;
  /** Router-reported price impact, in bps (excludes fees). */
  impactBps: number;
  route: string[];
}

export interface PricedPoint extends QuotePoint {
  valueInUsd: number;
  valueOutUsd: number;
  costUsd: number;
  /** All-in expected cost vs market: fees + impact + routing. */
  costBps: number;
}

export function priceQuote(q: QuotePoint, priceIn: number, priceOut: number): PricedPoint {
  const valueInUsd = q.amountIn * priceIn;
  const valueOutUsd = q.amountOut * priceOut;
  const costUsd = valueInUsd - valueOutUsd;
  return { ...q, valueInUsd, valueOutUsd, costUsd, costBps: valueInUsd > 0 ? (costUsd / valueInUsd) * 1e4 : 0 };
}

/** Tolerance that covers normal price movement between quote and landing, and no more. */
export function suggestSlippageBps(majorsOnly: boolean, impactBps: number): number {
  const floor = majorsOnly ? 30 : 100;
  return Math.min(500, Math.max(floor, Math.ceil((impactBps * 0.5 + floor) / 10) * 10));
}

export interface Prediction {
  /** The point at the requested size (fraction 1). */
  main: PricedPoint;
  ladder: PricedPoint[];
  suggestedSlippageBps: number;
  /** Most a sandwich bot can take from the trade at a loose 5% tolerance vs the suggested one. */
  looseToleranceRiskUsd: number;
  suggestedToleranceRiskUsd: number;
  /** Two half-size trades are meaningfully cheaper (≥20 bps) than one full-size trade. */
  splitHelps: boolean;
  advice: string[];
}

const pct = (bps: number) => `${(bps / 100).toFixed(bps >= 100 ? 1 : 2)}%`;
const money = (n: number) => `$${Math.abs(n) >= 100 ? n.toFixed(0) : n.toFixed(2)}`;

export function predict(points: PricedPoint[], majorsOnly: boolean): Prediction | null {
  const ladder = [...points].sort((a, b) => a.fraction - b.fraction);
  const main = ladder.find((p) => p.fraction === 1);
  if (!main) return null;
  const suggestedSlippageBps = suggestSlippageBps(majorsOnly, main.impactBps);
  const looseToleranceRiskUsd = main.valueOutUsd * 0.05;
  const suggestedToleranceRiskUsd = main.valueOutUsd * (suggestedSlippageBps / 1e4);
  const advice: string[] = [];

  advice.push(`Expect to pay about ${pct(main.costBps)} (${money(main.costUsd)}) all-in on this trade at today's prices: fees, price impact and routing.`);

  const half = ladder.find((p) => p.fraction === 0.5);
  const splitHelps = Boolean(half && main.costBps - half.costBps >= 20);
  if (half && splitHelps) {
    const saved = main.costUsd - 2 * half.costUsd;
    advice.push(
      `Size matters here: half the size costs ${pct(half.costBps)} instead of ${pct(main.costBps)}. Two half-size trades, a few minutes apart so arbitrage can pull the price back, would save about ${money(saved)}.`,
    );
  } else {
    advice.push(`Splitting won't help much: half the size costs about the same rate, so this pool is deep enough for your trade.`);
  }

  advice.push(
    `Set slippage tolerance to ${pct(suggestedSlippageBps)}. At 5%, a sandwich bot could take up to ${money(looseToleranceRiskUsd)} from this trade; at ${pct(suggestedSlippageBps)} it's at most ${money(suggestedToleranceRiskUsd)}.`,
  );

  return { main, ladder, suggestedSlippageBps, looseToleranceRiskUsd, suggestedToleranceRiskUsd, splitHelps, advice };
}
