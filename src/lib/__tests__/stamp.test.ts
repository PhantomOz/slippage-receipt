import { describe, expect, it } from "vitest";
import { summarize } from "../engine";
import { fieldsFromParams, fieldsToParams, memoText, parseMemo, receiptDigest, stampFields } from "../stamp";
import type { MeasuredSwap } from "../types";

const W = "5vfCdYZ8Q4yrgGgXA9ZC25U5zqFMFbiPHugYtGQ8R2fY";
const TO = 1_797_174_480;

function swap(txHash: string, costUsd: number, extra: Partial<MeasuredSwap> = {}): MeasuredSwap {
  return {
    txHash,
    timestamp: TO - 100,
    blockNumber: 1,
    legs: [],
    shape: "single",
    pools: [],
    dexes: ["orca"],
    status: "measured",
    confidence: "high",
    valueInUsd: 100,
    costUsd,
    costBps: costUsd * 100,
    ...extra,
  };
}

describe("receipt digest", () => {
  it("does not depend on the order swaps arrived in", async () => {
    const a = [swap("aaa", 0.1), swap("bbb", -0.02)];
    expect(await receiptDigest(W, 7, TO, a)).toBe(await receiptDigest(W, 7, TO, [...a].reverse()));
  });

  it("changes if any counted cost changes by a hundredth of a cent", async () => {
    const base = await receiptDigest(W, 7, TO, [swap("aaa", 0.1)]);
    expect(await receiptDigest(W, 7, TO, [swap("aaa", 0.1001)])).not.toBe(base);
    expect(await receiptDigest(W, 7, TO, [swap("aaa", 0.10004)])).toBe(base);
  });

  it("ignores excluded swaps and commits to the window", async () => {
    const base = await receiptDigest(W, 7, TO, [swap("aaa", 0.1)]);
    expect(await receiptDigest(W, 7, TO, [swap("aaa", 0.1), swap("ccc", 9, { confidence: "low" })])).toBe(base);
    expect(await receiptDigest(W, 7, TO + 60, [swap("aaa", 0.1)])).not.toBe(base);
    expect(await receiptDigest(W, 30, TO, [swap("aaa", 0.1)])).not.toBe(base);
  });
});

describe("memo round trip", () => {
  it("formats, stays under the memo size, and parses back", async () => {
    const swaps = [swap("aaa", 1.234), swap("bbb", -0.5)];
    const f = await stampFields(W, 7, TO, swaps, summarize(swaps));
    const text = memoText(f);
    expect(new TextEncoder().encode(text).length).toBeLessThan(300);
    expect(parseMemo(text)).toEqual(f);
    expect(fieldsFromParams(fieldsToParams(f))).toEqual(f);
    expect(f).toMatchObject({ n: 2, vol: 200, cost: 0.73, bps: 36.7 });
  });

  it("handles zero and negative totals without -0", async () => {
    const f = await stampFields(W, 1, TO, [], summarize([]));
    expect(memoText(f)).toContain("cost=0.00 bps=0.0");
    expect(parseMemo(memoText(f))).toEqual(f);
  });

  it("rejects malformed or out-of-range memos", () => {
    expect(parseMemo("hello")).toBeNull();
    const good = `slippage-receipt v1 w=${W} d=7 to=${TO} n=1 vol=1.00 cost=0.10 bps=1.0 h=${"a".repeat(32)}`;
    expect(parseMemo(good)).not.toBeNull();
    expect(parseMemo(good.replace("d=7", "d=31"))).toBeNull();
    expect(parseMemo(good.replace(`to=${TO}`, `to=${TO + 1}`))).toBeNull();
    expect(parseMemo(good.replace("h=a", "h=Z"))).toBeNull();
    expect(parseMemo(good + " extra")).toBeNull();
  });
});
