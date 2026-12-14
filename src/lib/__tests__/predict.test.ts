import { describe, expect, it } from "vitest";
import { predict, priceQuote, suggestSlippageBps, type QuotePoint } from "../predict";

// Real Jupiter quotes for 9.886 SOL -> Punch (2026-12-13), SOL $57.618968, Punch $0.00081548552.
const SOL_USD = 57.618968;
const PUNCH_USD = 0.0008154855232643227;
const q = (fraction: number, amountIn: number, amountOut: number, impactBps: number): QuotePoint => ({ fraction, amountIn, amountOut, impactBps, route: ["Pump.fun Amm"] });
const punch = [
  q(0.25, 2.4715, 173947.2579, 4.2),
  q(0.5, 4.943, 346452.0251, 45.7),
  q(1, 9.886, 687205.2695, 127.6),
  q(2, 19.772, 1365730.3559, 189.9),
].map((p) => priceQuote(p, SOL_USD, PUNCH_USD));

describe("predict", () => {
  it("prices a quote against the market", () => {
    const main = punch.find((p) => p.fraction === 1)!;
    expect(main.valueInUsd).toBeCloseTo(569.62, 2);
    expect(main.costUsd).toBeCloseTo(9.22, 2);
    expect(main.costBps).toBeCloseTo(161.8, 1);
  });

  it("recommends splitting when half the size is much cheaper", () => {
    const p = predict(punch, false)!;
    expect(p.advice[0]).toMatch(/about 1\.6% \(\$9\.22\)/);
    expect(p.advice[1]).toMatch(/half the size costs 0\.80% instead of 1\.6%/);
    expect(p.advice[1]).toMatch(/save about \$4\.65/);
    expect(p.splitHelps).toBe(true);
  });

  it("shows what a loose slippage setting exposes", () => {
    const p = predict(punch, false)!;
    expect(p.suggestedSlippageBps).toBe(170);
    expect(p.looseToleranceRiskUsd).toBeCloseTo(28.02, 2);
    expect(p.advice[2]).toMatch(/Set slippage tolerance to 1\.7%/);
  });

  it("says splitting won't help on a deep pool", () => {
    const deep = [q(0.5, 5, 288.1245, 0.1), q(1, 10, 576.2364, 0.7)].map((p) => priceQuote(p, 57.617257, 0.99976));
    const p = predict(deep, true)!;
    expect(p.advice[1]).toMatch(/Splitting won't help/);
    expect(p.splitHelps).toBe(false);
    expect(p.suggestedSlippageBps).toBe(40);
  });

  it("bounds suggested slippage", () => {
    expect(suggestSlippageBps(true, 0)).toBe(30);
    expect(suggestSlippageBps(false, 0)).toBe(100);
    expect(suggestSlippageBps(false, 5000)).toBe(500);
  });

  it("returns null without a full-size quote", () => {
    expect(predict(punch.filter((p) => p.fraction !== 1), false)).toBeNull();
  });
});
