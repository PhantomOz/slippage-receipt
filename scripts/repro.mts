// Reproducibility check: run the same fixed window twice through the API and compare digests.
// pnpm repro <wallet> [days]   (needs the app running on BASE, default http://localhost:3077)
import { receiptDigest } from "../src/lib/stamp";
import type { ReportEvent } from "../src/lib/report-events";
import type { MeasuredSwap } from "../src/lib/types";

const base = process.env.BASE ?? "http://localhost:3077";
const wallet = process.argv[2];
const days = Number(process.argv[3] ?? 1);
const to = Math.floor(Date.now() / 60_000) * 60 - 600; // 10 minutes ago, so candles are settled

async function runOnce(): Promise<{ swaps: MeasuredSwap[]; to: number }> {
  const res = await fetch(`${base}/api/report?wallet=${wallet}&days=${days}&to=${to}`);
  const text = await res.text();
  const swaps: MeasuredSwap[] = [];
  for (const line of text.trim().split("\n")) {
    const e = JSON.parse(line) as ReportEvent;
    if (e.type === "swap") swaps.push(e.swap);
    if (e.type === "error") throw new Error(e.message);
  }
  return { swaps, to };
}

const a = await runOnce();
const b = await runOnce();
const ha = await receiptDigest(wallet, days, to, a.swaps);
const hb = await receiptDigest(wallet, days, to, b.swaps);
const counted = (s: MeasuredSwap[]) => s.filter((x) => x.status === "measured" && x.confidence !== "low").length;
console.log({ to, runA: { swaps: a.swaps.length, counted: counted(a.swaps), h: ha }, runB: { swaps: b.swaps.length, counted: counted(b.swaps), h: hb }, match: ha === hb });
if (ha !== hb) {
  const mapB = new Map(b.swaps.map((s) => [s.txHash, s]));
  for (const s of a.swaps) {
    const o = mapB.get(s.txHash);
    if (!o || o.status !== s.status || o.confidence !== s.confidence || o.costUsd?.toFixed(4) !== s.costUsd?.toFixed(4))
      console.log("diff", s.txHash.slice(0, 10), s.status, s.confidence, s.costUsd, "|", o?.status, o?.confidence, o?.costUsd);
  }
  process.exit(1);
}
