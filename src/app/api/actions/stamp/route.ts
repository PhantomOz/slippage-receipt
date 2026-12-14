import type { ActionGetResponse, ActionPostRequest, ActionPostResponse } from "@solana/actions";
import { PublicKey } from "@solana/web3.js";
import type { NextRequest } from "next/server";
import { ACTION_HEADERS, buildStampTransaction } from "@/lib/solana";
import { fieldsFromParams, memoText } from "@/lib/stamp";
import { shortAddr } from "@/lib/format";

/**
 * Solana Action: stamp a receipt on-chain.
 * GET  -> action metadata.  POST {account} -> unsigned Memo transaction for `account` to sign.
 * The receipt fields travel in the query string; the verify page re-derives them, so the
 * signer cannot stamp numbers that do not match the data.
 */
export async function GET(req: NextRequest) {
  const f = fieldsFromParams(req.nextUrl.searchParams);
  const body: ActionGetResponse = {
    icon: new URL("/api/og/default", req.nextUrl.origin).toString(),
    title: f ? `Stamp a Slipwise receipt for ${shortAddr(f.wallet)}` : "Stamp a Slipwise receipt",
    description: f
      ? `$${f.cost.toFixed(2)} hidden cost on $${f.vol.toFixed(2)} of swaps (${f.bps.toFixed(1)} bps), last ${f.days}d. Signing writes this receipt to Solana as a memo.`
      : "Open a receipt on the site first.",
    label: "Stamp on Solana",
    disabled: !f,
  };
  return Response.json(body, { headers: ACTION_HEADERS });
}

export const OPTIONS = () => new Response(null, { headers: ACTION_HEADERS });

export async function POST(req: NextRequest) {
  const f = fieldsFromParams(req.nextUrl.searchParams);
  if (!f) return actionError("Malformed receipt");
  let account: PublicKey;
  try {
    account = new PublicKey(((await req.json()) as ActionPostRequest).account);
  } catch {
    return actionError("Invalid account");
  }
  if (account.toBase58() !== f.wallet) {
    return actionError(`Only the wallet this receipt is for (${shortAddr(f.wallet)}) can stamp it`);
  }
  try {
    const transaction = await buildStampTransaction(account, memoText(f));
    const body: ActionPostResponse = {
      type: "transaction",
      transaction,
      message: "Receipt stamped. Anyone can now re-verify it.",
    };
    return Response.json(body, { headers: ACTION_HEADERS });
  } catch (e) {
    return actionError(`Could not build transaction: ${(e as Error).message.slice(0, 120)}`, 502);
  }
}

function actionError(message: string, status = 400) {
  return Response.json({ message }, { status, headers: ACTION_HEADERS });
}
