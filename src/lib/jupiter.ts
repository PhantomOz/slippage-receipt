import "server-only";
import { mintForSymbol } from "@/lib/token-list";
import { SOL, USDC, USDT } from "./coingecko";

// Jupiter quote + swap-transaction builder. Keyless hosts, tried in order.
const QUOTE_HOSTS = process.env.JUPITER_QUOTE_URL
  ? [process.env.JUPITER_QUOTE_URL]
  : ["https://lite-api.jup.ag/swap/v1/quote", "https://api.jup.ag/swap/v1/quote"];
const SWAP_HOSTS = process.env.JUPITER_SWAP_URL
  ? [process.env.JUPITER_SWAP_URL]
  : ["https://lite-api.jup.ag/swap/v1/swap", "https://api.jup.ag/swap/v1/swap"];

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SYMBOLS: Record<string, string> = { SOL, WSOL: SOL, USDC, USDT };
export const MAJORS = new Set([SOL, USDC, USDT]);

/** A listed symbol (SOL, USDC, JUP, …) or a mint address → mint, else null. */
export function resolveToken(t: string | null | undefined): string | null {
  const v = (t ?? "").trim();
  return SYMBOLS[v.toUpperCase()] ?? mintForSymbol(v) ?? (MINT.test(v) ? v : null);
}

export const isAddress = (v: unknown): v is string => typeof v === "string" && MINT.test(v);

export interface JupQuote {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  /** Minimum out after slippage (ExactIn). */
  otherAmountThreshold: string;
  slippageBps: number;
  priceImpactPct: string;
  routePlan: { swapInfo: { label?: string; ammKey?: string } }[];
  error?: string;
}

async function tryHosts<T extends { error?: string }>(hosts: string[], call: (host: string) => Promise<Response>): Promise<T> {
  let lastError = "no Jupiter host reachable";
  for (const host of hosts) {
    let res: Response;
    try {
      res = await call(host);
    } catch (e) {
      lastError = (e as Error).message; // network/DNS failure: try the next host
      continue;
    }
    const body = (await res.json().catch(() => ({}))) as T;
    if (res.ok && !body.error) return body;
    lastError = body.error ?? `Jupiter ${res.status}`;
    if (res.status < 500 && res.status !== 429) break; // a real answer (e.g. no route): don't retry elsewhere
  }
  throw new Error(lastError);
}

export function quote(inMint: string, outMint: string, raw: bigint, slippageBps = 50): Promise<JupQuote> {
  const qs = new URLSearchParams({ inputMint: inMint, outputMint: outMint, amount: raw.toString(), slippageBps: String(slippageBps) });
  return tryHosts<JupQuote>(QUOTE_HOSTS, (host) =>
    fetch(`${host}?${qs}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) }),
  );
}

/** Max priority fee we let Jupiter add so the swap lands quickly: 0.0005 SOL. */
export const MAX_PRIORITY_LAMPORTS = 500_000;

/**
 * Unsigned swap transaction for `user`, built by Jupiter from the quote. No platform fee.
 * The user's wallet signs and sends it; funds never pass through this app.
 */
export async function swapTransaction(q: JupQuote, user: string): Promise<{ swapTransaction: string; lastValidBlockHeight: number }> {
  const body = JSON.stringify({
    quoteResponse: q,
    userPublicKey: user,
    wrapAndUnwrapSol: true,
    dynamicComputeUnitLimit: true,
    prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: MAX_PRIORITY_LAMPORTS, priorityLevel: "high" } },
  });
  return tryHosts<{ swapTransaction: string; lastValidBlockHeight: number; error?: string }>(SWAP_HOSTS, (host) =>
    fetch(host, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    }),
  );
}

export const routeLabels = (q: JupQuote) => [...new Set(q.routePlan.map((p) => p.swapInfo.label ?? "?"))];
export const routePools = (q: JupQuote) => [...new Set(q.routePlan.map((p) => p.swapInfo.ammKey).filter((k): k is string => !!k))];
