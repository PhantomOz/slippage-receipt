import type { MevCheck } from "./sandwich";
import type { MeasuredSwap } from "./types";

export interface TokenInfo {
  address: string;
  symbol: string;
  name: string;
  imageUrl?: string;
}

/** Newline-delimited JSON events streamed by GET /api/report. */
export type ReportEvent =
  | {
      type: "start";
      wallet: string;
      days: number;
      /** Window end, unix seconds (a whole minute). */
      to: number;
      legs: number;
      transactions: number;
      dustSkipped: number;
      analysed: number;
      capped: boolean;
      tokens: TokenInfo[];
    }
  | { type: "swap"; swap: MeasuredSwap }
  /** Fills about to be checked for sandwiches (the most expensive ones). */
  | { type: "mev-pending"; txHashes: string[] }
  | { type: "mev"; check: MevCheck }
  | { type: "done"; apiCalls: number; ms: number }
  | { type: "error"; message: string };
