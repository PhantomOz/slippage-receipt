// Live end-to-end check: pnpm smoke <wallet> [days] [maxSwaps]
import { fetchWalletLegs, coingeckoOracle, callsMade, tokenMeta } from "../src/lib/coingecko";
import { groupSwaps, measureSwap, summarize } from "../src/lib/engine";

const wallet = process.argv[2];
const days = Number(process.argv[3] ?? 7);
const limit = Number(process.argv[4] ?? 40);
const t0 = Date.now();
const { legs, truncated } = await fetchWalletLegs(wallet, days);
const swaps = groupSwaps(legs)
  .filter((s) => s.legs.some((l) => l.volumeUsd >= 1))
  .slice(0, limit);
const measured = await Promise.all(swaps.map((s) => measureSwap(s, coingeckoOracle)));
const meta = await tokenMeta(measured.flatMap((m) => [m.tokenIn, m.tokenOut].filter(Boolean) as string[]));
const sym = (a?: string) => (a ? meta.get(a)!.symbol : "?");
for (const m of measured.slice(0, 25)) {
  const trade = `${m.amountIn?.toPrecision(5)} ${sym(m.tokenIn)} -> ${m.amountOut?.toPrecision(5)} ${sym(m.tokenOut)}`;
  const result =
    m.costUsd !== undefined
      ? `$${m.costUsd.toFixed(4)} ${m.costBps!.toFixed(1)}bps ${m.confidence} ref ${m.refIn!.dex}/${m.refIn!.resolution}/${m.refIn!.stalenessSec}s ${m.refOut!.dex}/${m.refOut!.resolution}/${m.refOut!.stalenessSec}s`
      : m.note;
  console.log(new Date(m.timestamp * 1000).toISOString().slice(5, 19), m.shape.padEnd(9), m.status.padEnd(12), trade.padEnd(44), result);
}
const t = summarize(measured);
console.log({
  legs: legs.length,
  truncated,
  swaps: swaps.length,
  ...t,
  worst: t.worst.map((w) => [w.txHash.slice(0, 8), w.costUsd]),
  byDex: t.byDex.slice(0, 6),
  calls: callsMade(),
  ms: Date.now() - t0,
});
