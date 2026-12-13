// Sandwich detection: pure logic over Solana JSON-RPC (jsonParsed) data. No I/O here.

export const WSOL = "So11111111111111111111111111111111111111112";

/** Result of checking one fill for a same-block sandwich. */
export interface MevCheck {
  txHash: string;
  verdict: "sandwiched" | "clean" | "unknown";
  slot?: number;
  attacker?: string;
  frontTx?: string;
  backTx?: string;
  /** Amount of the victim's output token the bot bought just before the victim. */
  frontBought?: number;
  /** Amount of it the bot sold just after. */
  backSold?: number;
  note?: string;
}

/** Minimal shape of a block transaction fetched with transactionDetails "accounts". */
export interface BlockAccountsTx {
  transaction: { signatures: string[]; accountKeys: { pubkey: string; signer: boolean; writable: boolean }[] };
  meta: { err: unknown } | null;
}

export interface Bracket {
  attacker: string;
  frontTx: string;
  backTx: string;
}

/** Same-pool transactions the attacker can be at most this many pool-transactions away from the victim. */
const MAX_POOL_TX_GAP = 3;

/**
 * Find wallets that traded the same pool both just before and just after the victim in the
 * same block: the sandwich shape. Shape alone is not proof (market makers update quotes this
 * way), so callers must confirm the token flows with `isSandwich`.
 */
export function findBrackets(txs: BlockAccountsTx[], victimSig: string, pools: string[]): Bracket[] {
  const poolSet = new Set(pools);
  const touches: { sig: string; signer: string }[] = [];
  for (const t of txs) {
    if (t.meta?.err) continue;
    const keys = t.transaction.accountKeys;
    if (!keys.some((k) => k.writable && poolSet.has(k.pubkey))) continue;
    const signer = keys.find((k) => k.signer)?.pubkey ?? "";
    touches.push({ sig: t.transaction.signatures[0], signer });
  }
  const v = touches.findIndex((t) => t.sig === victimSig);
  if (v < 0) return [];
  const victim = touches[v].signer;
  const before = touches.slice(Math.max(0, v - MAX_POOL_TX_GAP), v).reverse();
  const after = touches.slice(v + 1, v + 1 + MAX_POOL_TX_GAP);
  const out: Bracket[] = [];
  for (const f of before) {
    if (f.signer === victim || out.some((b) => b.attacker === f.signer)) continue;
    const b = after.find((a) => a.signer === f.signer);
    if (b) out.push({ attacker: f.signer, frontTx: f.sig, backTx: b.sig });
  }
  return out;
}

/** Minimal shape of getTransaction(jsonParsed). */
export interface ParsedTx {
  meta: {
    err: unknown;
    fee: number;
    preBalances: number[];
    postBalances: number[];
    preTokenBalances: TokenBalance[];
    postTokenBalances: TokenBalance[];
  } | null;
  transaction: { message: { accountKeys: { pubkey: string }[] } };
}
interface TokenBalance {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: { uiAmountString?: string };
}

/** Net token changes for `owner` in one transaction. Native SOL is folded into WSOL; the network fee is added back. */
export function ownerDeltas(tx: ParsedTx, owner: string): Record<string, number> {
  const m = tx.meta;
  if (!m) return {};
  const amt = (b?: TokenBalance) => Number(b?.uiTokenAmount.uiAmountString ?? 0) || 0;
  const d: Record<string, number> = {};
  const add = (mint: string, v: number) => (d[mint] = (d[mint] ?? 0) + v);
  const indices = new Set([...m.preTokenBalances, ...m.postTokenBalances].filter((b) => b.owner === owner).map((b) => b.accountIndex));
  for (const i of indices) {
    const pre = m.preTokenBalances.find((b) => b.accountIndex === i);
    const post = m.postTokenBalances.find((b) => b.accountIndex === i);
    add((post ?? pre)!.mint, amt(post) - amt(pre));
  }
  const keyIdx = tx.transaction.message.accountKeys.findIndex((k) => k.pubkey === owner);
  if (keyIdx >= 0) {
    const fee = keyIdx === 0 ? m.fee : 0;
    add(WSOL, (m.postBalances[keyIdx] - m.preBalances[keyIdx] + fee) / 1e9);
  }
  for (const k of Object.keys(d)) if (Math.abs(d[k]) < 1e-12) delete d[k];
  return d;
}

/**
 * A bracket is a sandwich when the front-runner bought the token the victim bought, and the
 * back-runner sold most of it back. (The bot's own profit is not reported: bots keep inventory
 * and pay validator tips, so a per-pair P&L would be a guess.)
 */
export function isSandwich(
  front: Record<string, number>,
  back: Record<string, number>,
  victimTokenOut: string,
): { sandwiched: boolean; frontBought: number; backSold: number } {
  const frontBought = front[victimTokenOut] ?? 0;
  const backSold = -(back[victimTokenOut] ?? 0);
  return { sandwiched: frontBought > 0 && backSold >= 0.5 * frontBought, frontBought, backSold };
}
