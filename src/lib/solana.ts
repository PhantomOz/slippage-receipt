import "server-only";
import { MEMO_PROGRAM_ID, createActionHeaders } from "@solana/actions";
import { Connection, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { parseMemo, type StampFields } from "./stamp";

const RPC = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
const MEMO = new PublicKey(MEMO_PROGRAM_ID);

export function connection(): Connection {
  return new Connection(RPC, "confirmed");
}

/** CORS + X-Action-Version + X-Blockchain-Ids headers required by Solana Actions clients. */
export const ACTION_HEADERS = createActionHeaders({ chainId: "mainnet", actionVersion: "2.4" });

/** Unsigned transaction with one Memo instruction, signed (and paid) by `account`. */
export async function buildStampTransaction(account: PublicKey, memo: string): Promise<string> {
  const conn = connection();
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: account, blockhash, lastValidBlockHeight }).add(
    new TransactionInstruction({
      programId: MEMO,
      keys: [{ pubkey: account, isSigner: true, isWritable: false }],
      data: Buffer.from(memo, "utf8"),
    }),
  );
  return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
}

export interface StampRecord {
  signature: string;
  fields: StampFields;
  /** Fee payer: the wallet that signed the stamp. */
  signer: string;
  blockTime: number | null;
  slot: number;
}

const SIG_RE = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;

interface RpcParsedTx {
  slot: number;
  blockTime: number | null;
  meta: { err: unknown } | null;
  transaction: {
    message: {
      accountKeys: { pubkey: string; signer: boolean }[];
      instructions: { programId: string; parsed?: unknown }[];
    };
  };
}

/**
 * Read a stamp back from chain. Returns null if the tx is missing, failed, or has no receipt memo.
 * Uses raw JSON-RPC because web3.js 1.x cannot request version-1 transactions, which wallets now send.
 */
export async function readStamp(signature: string): Promise<StampRecord | null> {
  if (!SIG_RE.test(signature)) return null;
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getTransaction",
      params: [signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }],
    }),
    cache: "no-store",
  });
  const body = (await res.json()) as { result?: RpcParsedTx | null; error?: { message: string } };
  if (body.error) throw new Error(body.error.message);
  const tx = body.result;
  if (!tx || tx.meta?.err) return null;
  const memoId = MEMO.toBase58();
  for (const ix of tx.transaction.message.instructions) {
    if (ix.programId !== memoId || typeof ix.parsed !== "string") continue;
    const fields = parseMemo(ix.parsed);
    if (!fields) continue;
    const signer = tx.transaction.message.accountKeys.find((k) => k.signer)?.pubkey ?? "";
    return { signature, fields, signer, blockTime: tx.blockTime, slot: tx.slot };
  }
  return null;
}
