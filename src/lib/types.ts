/** One swap leg as returned by CoinGecko's onchain wallet-trades endpoint, parsed. */
export interface TradeLeg {
  txHash: string;
  /** Unix seconds. */
  timestamp: number;
  blockNumber: number;
  poolAddress: string;
  dex: string;
  fromToken: string;
  toToken: string;
  fromAmount: number;
  toAmount: number;
  /** CoinGecko's own USD valuation of the leg. Shown for context only, never used as the reference. */
  volumeUsd: number;
}

export type SwapShape = "single" | "multi-hop" | "complex";

/** All legs of one transaction folded into a single net trade. */
export interface Swap {
  txHash: string;
  timestamp: number;
  blockNumber: number;
  legs: TradeLeg[];
  shape: SwapShape;
  /** Set when shape !== "complex". */
  tokenIn?: string;
  tokenOut?: string;
  amountIn?: number;
  amountOut?: number;
  /** Why the swap could not be reduced to one-in / one-out. */
  complexReason?: string;
  pools: string[];
  dexes: string[];
}

export type Resolution = "1s" | "1m";

/** A USD price for a token taken from a reference pool candle strictly before the trade. */
export interface RefPrice {
  priceUsd: number;
  poolAddress: string;
  poolName: string;
  dex: string;
  /** Unix seconds when the candle closed (start + resolution). */
  candleClose: number;
  resolution: Resolution;
  /** Seconds between candle close and the trade. */
  stalenessSec: number;
  /**
   * True when no independent pool had data and the price comes from the trade's own pool,
   * from a candle that closed before the fill. Captures the pre-trade price the trader faced,
   * but cannot see manipulation of that pool earlier in time, so confidence is capped at medium.
   */
  samePool?: boolean;
}

export interface PriceOracle {
  /**
   * USD price of `token` immediately before `timestamp`, read from a pool that is not
   * in `excludePools` (the trade's own pools, whose price already contains the trade's impact).
   */
  usdPriceBefore(token: string, timestamp: number, excludePools: string[]): Promise<RefPrice | null>;
}

export type Confidence = "high" | "medium" | "low";

export type SwapStatus = "measured" | "no-reference" | "complex";

export interface MeasuredSwap extends Swap {
  status: SwapStatus;
  refIn?: RefPrice;
  refOut?: RefPrice;
  /** amountIn valued at the reference price. */
  valueInUsd?: number;
  /** amountOut valued at the reference price. */
  valueOutUsd?: number;
  /** What amountIn was worth in tokenOut at the reference prices. */
  expectedOut?: number;
  /** valueInUsd - valueOutUsd. Positive = the trader paid this much over market. Negative = price improvement. */
  costUsd?: number;
  /** costUsd / valueInUsd in basis points. */
  costBps?: number;
  confidence?: Confidence;
  note?: string;
}

export interface ReportTotals {
  swapsMeasured: number;
  swapsExcluded: number;
  volumeUsd: number;
  costUsd: number;
  /** Volume-weighted cost in bps across measured swaps. */
  costBps: number;
  worst: MeasuredSwap[];
  byDex: { dex: string; swaps: number; volumeUsd: number; costUsd: number; costBps: number }[];
}
