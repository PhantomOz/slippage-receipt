import type { MeasuredSwap, ReportTotals } from "./types";

/**
 * A stamped receipt is a Memo instruction signed by a wallet:
 *
 *   slippage-receipt v1 w=<wallet> d=<days> to=<unix> n=<counted> vol=<usd> cost=<usd> bps=<bps> h=<sha256 prefix>
 *
 * `h` commits to every counted fill (tx signature + cost to 1/100 cent), so anyone can re-run
 * the same window and check the receipt was not edited.
 */
export const MEMO_PREFIX = "slippage-receipt v1";

export interface StampFields {
  wallet: string;
  days: number;
  to: number;
  n: number;
  vol: number;
  cost: number;
  bps: number;
  h: string;
}

/** Counted = included in the totals (see summarize). */
export function countedSwaps(swaps: MeasuredSwap[]): MeasuredSwap[] {
  return swaps.filter((s) => s.status === "measured" && s.confidence !== "low");
}

export function digestInput(wallet: string, days: number, to: number, swaps: MeasuredSwap[]): string {
  const lines = countedSwaps(swaps)
    .map((s) => `${s.txHash}:${s.costUsd!.toFixed(4)}`)
    .sort();
  return [MEMO_PREFIX, wallet, days, to, ...lines].join("\n");
}

/** First 32 hex chars (128 bits) of SHA-256: enough to make tampering infeasible, short enough for a memo. */
export async function receiptDigest(wallet: string, days: number, to: number, swaps: MeasuredSwap[]): Promise<string> {
  const bytes = new TextEncoder().encode(digestInput(wallet, days, to, swaps));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...hash].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

export async function stampFields(
  wallet: string,
  days: number,
  to: number,
  swaps: MeasuredSwap[],
  totals: ReportTotals,
): Promise<StampFields> {
  return {
    wallet,
    days,
    to,
    n: totals.swapsMeasured,
    vol: round(totals.volumeUsd, 2),
    cost: round(totals.costUsd, 2),
    bps: round(totals.costBps, 1),
    h: await receiptDigest(wallet, days, to, swaps),
  };
}

export function memoText(f: StampFields): string {
  return `${MEMO_PREFIX} w=${f.wallet} d=${f.days} to=${f.to} n=${f.n} vol=${f.vol.toFixed(2)} cost=${f.cost.toFixed(2)} bps=${f.bps.toFixed(1)} h=${f.h}`;
}

const MEMO_RE = new RegExp(
  `^${MEMO_PREFIX} w=([1-9A-HJ-NP-Za-km-z]{32,44}) d=(\\d{1,2}) to=(\\d{10}) n=(\\d+) vol=(-?\\d+\\.\\d{2}) cost=(-?\\d+\\.\\d{2}) bps=(-?\\d+\\.\\d) h=([0-9a-f]{32})$`,
);

export function parseMemo(text: string): StampFields | null {
  const m = MEMO_RE.exec(text.trim());
  if (!m) return null;
  const f: StampFields = {
    wallet: m[1],
    days: Number(m[2]),
    to: Number(m[3]),
    n: Number(m[4]),
    vol: Number(m[5]),
    cost: Number(m[6]),
    bps: Number(m[7]),
    h: m[8],
  };
  if (f.days < 1 || f.days > 30 || f.to % 60 !== 0) return null;
  return f;
}

/** Query-string form used by the stamp Action endpoint. */
export function fieldsToParams(f: StampFields): URLSearchParams {
  return new URLSearchParams({
    w: f.wallet,
    d: String(f.days),
    to: String(f.to),
    n: String(f.n),
    vol: f.vol.toFixed(2),
    cost: f.cost.toFixed(2),
    bps: f.bps.toFixed(1),
    h: f.h,
  });
}

export function fieldsFromParams(p: URLSearchParams): StampFields | null {
  const text = `${MEMO_PREFIX} w=${p.get("w")} d=${p.get("d")} to=${p.get("to")} n=${p.get("n")} vol=${p.get("vol")} cost=${p.get("cost")} bps=${p.get("bps")} h=${p.get("h")}`;
  return parseMemo(text);
}

function round(n: number, d: number): number {
  const f = 10 ** d;
  return Math.round(n * f) / f + 0; // + 0 turns -0 into 0
}
