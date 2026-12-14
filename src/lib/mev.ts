import "server-only";
import { findBrackets, isSandwich, ownerDeltas, type BlockAccountsTx, type MevCheck, type ParsedTx } from "./sandwich";
import type { MeasuredSwap } from "./types";

const RPC = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";

export async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
    if ((res.status === 429 || res.status >= 500) && attempt < 2) {
      await new Promise((r) => setTimeout(r, 800 * 2 ** attempt));
      continue;
    }
    if (!res.ok) throw new Error(`RPC ${res.status}`);
    const body = (await res.json()) as { result?: T; error?: { message: string } };
    if (body.error) throw new Error(body.error.message);
    return body.result as T;
  }
}

const blockCache = new Map<number, Promise<BlockAccountsTx[]>>();

function blockTxs(slot: number): Promise<BlockAccountsTx[]> {
  let p = blockCache.get(slot);
  if (!p) {
    p = rpc<{ transactions: BlockAccountsTx[] } | null>("getBlock", [
      slot,
      { encoding: "jsonParsed", transactionDetails: "accounts", maxSupportedTransactionVersion: 1, rewards: false, commitment: "confirmed" },
    ]).then((b) => b?.transactions ?? []);
    p.catch(() => blockCache.delete(slot));
    blockCache.set(slot, p);
    if (blockCache.size > 64) blockCache.delete(blockCache.keys().next().value!);
  }
  return p;
}

function parsedTx(sig: string): Promise<ParsedTx | null> {
  return rpc<ParsedTx | null>("getTransaction", [
    sig,
    { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" },
  ]);
}

/** Check one priced fill for a same-block sandwich on the pools it traded. */
export async function checkSandwich(swap: MeasuredSwap): Promise<MevCheck> {
  const base: MevCheck = { txHash: swap.txHash, verdict: "unknown", slot: swap.blockNumber };
  if (!swap.tokenIn || !swap.tokenOut) return { ...base, note: "not a simple swap" };
  try {
    const txs = await blockTxs(swap.blockNumber);
    const brackets = findBrackets(txs, swap.txHash, swap.pools);
    if (!txs.some((t) => t.transaction.signatures[0] === swap.txHash)) {
      return { ...base, note: "transaction not found in its block" };
    }
    for (const b of brackets.slice(0, 2)) {
      const [front, back] = await Promise.all([parsedTx(b.frontTx), parsedTx(b.backTx)]);
      if (!front || !back) continue;
      const res = isSandwich(ownerDeltas(front, b.attacker), ownerDeltas(back, b.attacker), swap.tokenOut);
      if (!res.sandwiched) continue;
      return {
        ...base,
        verdict: "sandwiched",
        attacker: b.attacker,
        frontTx: b.frontTx,
        backTx: b.backTx,
        frontBought: res.frontBought,
        backSold: res.backSold,
      };
    }
    return {
      ...base,
      verdict: "clean",
      note: brackets.length
        ? "a wallet traded this pool on both sides of the fill, but its token flows were not a sandwich"
        : "no wallet traded this pool on both sides of the fill in the same block",
    };
  } catch (e) {
    return { ...base, note: `could not check: ${(e as Error).message.slice(0, 100)}` };
  }
}
