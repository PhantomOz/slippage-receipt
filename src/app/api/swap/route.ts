import type { NextRequest } from "next/server";
import { tokenMeta } from "@/lib/coingecko";
import { isAddress, quote, resolveToken, routeLabels, routePools, swapTransaction } from "@/lib/jupiter";

export const maxDuration = 30;

/**
 * Build an unsigned Jupiter swap transaction for the connected wallet, at the slippage
 * the prediction suggested. POST { in, out, amount, slippageBps, account }.
 * Non-custodial: the wallet signs and sends; no app fee is added.
 */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const tokenIn = resolveToken(String(body.in ?? ""));
  const tokenOut = resolveToken(String(body.out ?? ""));
  const amount = Number(body.amount);
  const slippageBps = Math.round(Number(body.slippageBps));
  const account = body.account;

  if (!tokenIn || !tokenOut || tokenIn === tokenOut) return Response.json({ error: "Give two different tokens" }, { status: 400 });
  if (!(amount > 0) || !Number.isFinite(amount)) return Response.json({ error: "Amount must be a positive number" }, { status: 400 });
  if (!(slippageBps >= 1 && slippageBps <= 500)) return Response.json({ error: "Slippage must be between 0.01% and 5%" }, { status: 400 });
  if (!isAddress(account)) return Response.json({ error: "Connect a wallet first" }, { status: 400 });

  try {
    const meta = await tokenMeta([tokenIn, tokenOut]);
    const decIn = meta.get(tokenIn)?.decimals;
    const decOut = meta.get(tokenOut)?.decimals;
    if (decIn === undefined || decOut === undefined) return Response.json({ error: "Unknown token decimals" }, { status: 404 });

    const raw = BigInt((amount * 10 ** decIn).toFixed(0));
    const q = await quote(tokenIn, tokenOut, raw, slippageBps);
    const tx = await swapTransaction(q, account);
    return Response.json(
      {
        transaction: tx.swapTransaction,
        lastValidBlockHeight: tx.lastValidBlockHeight,
        tokenIn,
        tokenOut,
        amountIn: Number(q.inAmount) / 10 ** decIn,
        expectedOut: Number(q.outAmount) / 10 ** decOut,
        minOut: Number(q.otherAmountThreshold) / 10 ** decOut,
        slippageBps: q.slippageBps,
        route: routeLabels(q),
        pools: routePools(q),
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (e) {
    return Response.json({ error: `Couldn't build the swap: ${(e as Error).message}` }, { status: 502 });
  }
}
