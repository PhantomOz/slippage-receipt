import type { ActionGetResponse, ActionPostRequest, ActionPostResponse } from "@solana/actions";
import { PublicKey } from "@solana/web3.js";
import type { NextRequest } from "next/server";
import { shortAddr } from "@/lib/format";
import { ACTION_HEADERS, readStamp } from "@/lib/solana";

/**
 * Blink for a stamped receipt: `/r/<signature>` unfurls into this card.
 * The buttons are external links: open the receipt, or run the viewer's own wallet.
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/actions/receipt/[sig]">) {
  const { sig } = await ctx.params;
  const origin = req.nextUrl.origin;
  const stamp = await readStamp(sig).catch(() => null);
  const base = `/api/actions/receipt/${sig}`;

  const body: ActionGetResponse = stamp
    ? {
        icon: `${origin}/api/og/${sig}`,
        title: `Slipwise receipt · ${shortAddr(stamp.fields.wallet)}`,
        description: `$${stamp.fields.cost.toFixed(2)} hidden cost on $${stamp.fields.vol.toFixed(2)} of swaps (${stamp.fields.bps.toFixed(1)} bps) over ${stamp.fields.days}d, ${stamp.fields.n} fills priced against CoinGecko pool data. Stamped on Solana${stamp.signer === stamp.fields.wallet ? " by the wallet owner" : ""}.`,
        label: "Open receipt",
        links: {
          actions: [
            { type: "external-link", label: "Check my wallet", href: `${base}?go=mine` },
            { type: "external-link", label: "Verify this receipt", href: `${base}?go=view` },
          ],
        },
      }
    : {
        icon: `${origin}/api/og/default`,
        title: "Slipwise receipt",
        description: "No stamped receipt found for this transaction.",
        label: "Not found",
        disabled: true,
      };
  return Response.json(body, { headers: ACTION_HEADERS });
}

export const OPTIONS = () => new Response(null, { headers: ACTION_HEADERS });

export async function POST(req: NextRequest, ctx: RouteContext<"/api/actions/receipt/[sig]">) {
  const { sig } = await ctx.params;
  const origin = req.nextUrl.origin;
  let externalLink = `${origin}/r/${sig}`;
  if (req.nextUrl.searchParams.get("go") === "mine") {
    try {
      const account = new PublicKey(((await req.json()) as ActionPostRequest).account).toBase58();
      externalLink = `${origin}/receipt?wallet=${account}&days=7`;
    } catch {
      externalLink = origin;
    }
  }
  const body: ActionPostResponse = { type: "external-link", externalLink };
  return Response.json(body, { headers: ACTION_HEADERS });
}
