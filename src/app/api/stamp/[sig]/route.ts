import type { NextRequest } from "next/server";
import { readStamp } from "@/lib/solana";

/** Read a stamped receipt from chain (used by the /r/<sig> verify page). */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/stamp/[sig]">) {
  const { sig } = await ctx.params;
  try {
    const stamp = await readStamp(sig);
    if (!stamp) return Response.json({ error: "No slippage receipt memo in this transaction" }, { status: 404 });
    return Response.json(stamp);
  } catch (e) {
    return Response.json({ error: `RPC error: ${(e as Error).message.slice(0, 120)}` }, { status: 502 });
  }
}
