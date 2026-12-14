import type { NextRequest } from "next/server";
import { coingeckoOracle } from "@/lib/coingecko";
import { measureFill } from "@/lib/fill";
import { isAddress, resolveToken } from "@/lib/jupiter";
import { rpc } from "@/lib/mev";
import type { ParsedTx } from "@/lib/sandwich";

export const maxDuration = 60;

const SIG = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;

/**
 * What a swap sent from /check actually cost, priced the same way as a receipt.
 * GET ?sig&owner&in&out&exactIn[&pools=a,b]. Returns {status:"pending"} until the tx is visible.
 */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const sig = sp.get("sig") ?? "";
  const owner = sp.get("owner");
  const tokenIn = resolveToken(sp.get("in"));
  const tokenOut = resolveToken(sp.get("out"));
  const exactIn = Number(sp.get("exactIn"));
  const pools = (sp.get("pools") ?? "").split(",").filter(isAddress).slice(0, 8);
  if (!SIG.test(sig) || !isAddress(owner) || !tokenIn || !tokenOut) {
    return Response.json({ error: "Bad parameters" }, { status: 400 });
  }

  try {
    const tx = await rpc<(ParsedTx & { blockTime: number | null; slot: number }) | null>("getTransaction", [
      sig,
      { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" },
    ]);
    if (!tx) return Response.json({ status: "pending" }, { headers: { "cache-control": "no-store" } });
    if (tx.meta?.err) {
      return Response.json({ status: "failed", error: describeError(tx.meta.err), slot: tx.slot });
    }
    const fill = measureFill(tx, owner, tokenIn, tokenOut, exactIn > 0 ? exactIn : undefined);
    if (!fill) return Response.json({ status: "failed", error: "Transaction landed but didn't swap these tokens for this wallet" });

    const at = tx.blockTime ?? Math.floor(Date.now() / 1000);
    const [refIn, refOut] = await Promise.all([
      coingeckoOracle.usdPriceBefore(tokenIn, at, pools),
      coingeckoOracle.usdPriceBefore(tokenOut, at, pools),
    ]);
    if (!refIn || !refOut) {
      return Response.json({ status: "landed", slot: tx.slot, blockTime: at, ...fill, note: "No CoinGecko price yet to measure the cost" });
    }
    const valueInUsd = fill.amountIn * refIn.priceUsd;
    const valueOutUsd = fill.amountOut * refOut.priceUsd;
    const costUsd = valueInUsd - valueOutUsd;
    return Response.json(
      {
        status: "landed",
        slot: tx.slot,
        blockTime: at,
        ...fill,
        valueInUsd,
        valueOutUsd,
        costUsd,
        costBps: valueInUsd > 0 ? (costUsd / valueInUsd) * 1e4 : 0,
        refIn,
        refOut,
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}

function describeError(err: unknown): string {
  const s = JSON.stringify(err);
  // Jupiter's program error 0x1771 (6001) = SlippageToleranceExceeded
  if (/6001|0x1771/.test(s)) return "Price moved more than your slippage tolerance, so the swap was cancelled. Nothing was traded except the network fee.";
  return `Transaction failed on-chain: ${s}`;
}
