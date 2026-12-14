// Measure what a landed swap actually did: pure, over a parsed transaction. No I/O.
import { ownerDeltas, WSOL, type ParsedTx } from "./sandwich";

export interface FillAmounts {
  amountIn: number;
  amountOut: number;
}

/**
 * Amounts the owner sent and received in this transaction.
 * Native SOL is folded into WSOL and the network fee is added back (it isn't a trading cost).
 * For an exact-in swap pass `exactIn`: Jupiter spends exactly the quoted input, while the raw
 * SOL balance change also includes rent for any token account the swap had to create.
 */
export function measureFill(tx: ParsedTx, owner: string, tokenIn: string, tokenOut: string, exactIn?: number): FillAmounts | null {
  if (!tx.meta || tx.meta.err) return null;
  const d = ownerDeltas(tx, owner);
  const amountOut = d[tokenOut] ?? 0;
  const amountIn = exactIn ?? -(d[tokenIn] ?? 0);
  if (!(amountOut > 0) || !(amountIn > 0)) return null;
  return { amountIn, amountOut };
}

export { WSOL };
