import type { NextRequest } from "next/server";
import { coingeckoOracle, tokenMeta } from "@/lib/coingecko";
import { MAJORS, quote, resolveToken as resolve, routeLabels } from "@/lib/jupiter";
import { predict, priceQuote, SIZE_FRACTIONS, type QuotePoint } from "@/lib/predict";

export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const tokenIn = resolve(sp.get("in"));
  const tokenOut = resolve(sp.get("out"));
  const amount = Number(sp.get("amount"));
  if (!tokenIn || !tokenOut || tokenIn === tokenOut) {
    return Response.json({ error: "Give two different tokens: SOL, USDC, USDT or a mint address" }, { status: 400 });
  }
  if (!(amount > 0) || !Number.isFinite(amount)) return Response.json({ error: "Amount must be a positive number" }, { status: 400 });

  try {
    const meta = await tokenMeta([tokenIn, tokenOut]);
    const decIn = meta.get(tokenIn)?.decimals;
    const decOut = meta.get(tokenOut)?.decimals;
    if (decIn === undefined || decOut === undefined) {
      return Response.json({ error: "CoinGecko has no data for one of these tokens" }, { status: 404 });
    }

    const now = Math.floor(Date.now() / 1000);
    const [refIn, refOut, ...quotes] = await Promise.all([
      coingeckoOracle.usdPriceBefore(tokenIn, now, []),
      coingeckoOracle.usdPriceBefore(tokenOut, now, []),
      ...SIZE_FRACTIONS.map((f) =>
        quote(tokenIn, tokenOut, BigInt((amount * f * 10 ** decIn).toFixed(0))).then(
          (q) => ({ f, q }),
          (e: Error) => ({ f, error: e.message }),
        ),
      ),
    ]);
    if (!refIn || !refOut) {
      return Response.json({ error: "No recent CoinGecko market price for one of these tokens" }, { status: 404 });
    }

    const points: QuotePoint[] = [];
    let routeError: string | undefined;
    for (const r of quotes) {
      if ("error" in r) {
        routeError ??= r.error;
        continue;
      }
      points.push({
        fraction: r.f,
        amountIn: Number(r.q.inAmount) / 10 ** decIn,
        amountOut: Number(r.q.outAmount) / 10 ** decOut,
        impactBps: Number(r.q.priceImpactPct) * 1e4,
        route: routeLabels(r.q),
      });
    }
    const priced = points.map((p) => priceQuote(p, refIn.priceUsd, refOut.priceUsd));
    const prediction = predict(priced, MAJORS.has(tokenIn) && MAJORS.has(tokenOut));
    if (!prediction) {
      return Response.json({ error: `No route for this trade${routeError ? `: ${routeError}` : ""}` }, { status: 404 });
    }
    return Response.json(
      {
        tokenIn: meta.get(tokenIn),
        tokenOut: meta.get(tokenOut),
        amount,
        refIn,
        refOut,
        quotedAt: now,
        ...prediction,
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
