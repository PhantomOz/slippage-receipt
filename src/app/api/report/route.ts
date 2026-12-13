import type { NextRequest } from "next/server";
import { callsMade, coingeckoOracle, CoinGeckoError, currentMinute, fetchWalletLegs, tokenMeta } from "@/lib/coingecko";
import { groupSwaps, measureSwap } from "@/lib/engine";
import type { ReportEvent } from "@/lib/report-events";

export const maxDuration = 300;

const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
/** Skip transactions whose largest leg is below this (bot dust distorts bps). */
const MIN_LEG_USD = 1;
const MAX_SWAPS = 150;
const WORKERS = 6;

export async function GET(request: NextRequest) {
  const wallet = request.nextUrl.searchParams.get("wallet")?.trim() ?? "";
  const days = Math.min(30, Math.max(1, Number(request.nextUrl.searchParams.get("days") ?? 7) || 7));
  if (!SOLANA_ADDRESS.test(wallet)) {
    return Response.json({ error: "Not a Solana address" }, { status: 400 });
  }
  // A fixed window end makes the report reproducible (used to verify stamped receipts).
  const toParam = Number(request.nextUrl.searchParams.get("to"));
  const now = currentMinute();
  if (toParam && (toParam % 60 !== 0 || toParam > now)) {
    return Response.json({ error: "`to` must be a past unix minute" }, { status: 400 });
  }
  const to = toParam || now;

  const started = Date.now();
  const callsAtStart = callsMade();
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: ReportEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      try {
        const { legs, truncated } = await fetchWalletLegs(wallet, days, to);
        const all = groupSwaps(legs);
        const sized = all.filter((s) => s.legs.some((l) => l.volumeUsd >= MIN_LEG_USD));
        const swaps = sized.slice(0, MAX_SWAPS);

        const tokens = await tokenMeta(swaps.flatMap((s) => s.legs.flatMap((l) => [l.fromToken, l.toToken])));
        send({
          type: "start",
          wallet,
          days,
          to,
          legs: legs.length,
          transactions: all.length,
          dustSkipped: all.length - sized.length,
          analysed: swaps.length,
          capped: sized.length > swaps.length || truncated,
          tokens: [...tokens.values()],
        });

        let next = 0;
        const worker = async () => {
          while (next < swaps.length) {
            const swap = swaps[next++];
            try {
              send({ type: "swap", swap: await measureSwap(swap, coingeckoOracle) });
            } catch (e) {
              send({ type: "swap", swap: { ...swap, status: "no-reference", note: `lookup failed: ${(e as Error).message.slice(0, 120)}` } });
            }
          }
        };
        await Promise.all(Array.from({ length: WORKERS }, worker));
        send({ type: "done", apiCalls: callsMade() - callsAtStart, ms: Date.now() - started });
      } catch (e) {
        const msg = e instanceof CoinGeckoError ? `CoinGecko returned ${e.status}` : (e as Error).message;
        send({ type: "error", message: msg });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}
