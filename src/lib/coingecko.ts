import "server-only";
import { parseLeg, type RawWalletTrade } from "./engine";
import type { PriceOracle, RefPrice, Resolution, TradeLeg } from "./types";

const BASE = "https://pro-api.coingecko.com/api/v3";
const NETWORK = "solana";

export const SOL = "So11111111111111111111111111111111111111112";
export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
/** A reference pool must pair the token with one of these, so its USD price rests on deep markets. */
const TRUSTED_QUOTES = new Set([SOL, USDC, USDT]);

function apiKey(): string {
  const k = process.env.COINGECKO_PRO_API_KEY;
  if (!k) throw new Error("COINGECKO_PRO_API_KEY is not set");
  return k;
}

// ---- request plumbing: concurrency cap + retry on 429/5xx ------------------------------

const MAX_CONCURRENT = 8;
let active = 0;
const waiting: (() => void)[] = [];

async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) await new Promise<void>((r) => waiting.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

export class CoinGeckoError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

let callCount = 0;
export function callsMade(): number {
  return callCount;
}

export async function cg<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, String(v));
  for (let attempt = 0; ; attempt++) {
    const res = await withSlot(() => {
      callCount++;
      return fetch(url, { headers: { "x-cg-pro-api-key": apiKey(), accept: "application/json" }, cache: "no-store" });
    });
    if (res.ok) return (await res.json()) as T;
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
      continue;
    }
    const body = await res.text().catch(() => "");
    throw new CoinGeckoError(res.status, `CoinGecko ${res.status} on ${path}: ${body.slice(0, 200)}`);
  }
}

// ---- wallet trades ---------------------------------------------------------------------

interface WalletTradesResponse {
  data: RawWalletTrade[];
  meta: { next_cursor: string | null };
}

const DAY = 86_400;

/** Window end used when none is given: the current minute, so a report can be reproduced exactly. */
export function currentMinute(): number {
  return Math.floor(Date.now() / 60_000) * 60;
}

/** All legs in the `days` days ending at `to` (max 30, one API window), newest first, capped at `maxLegs`. */
export async function fetchWalletLegs(
  wallet: string,
  days: number,
  to: number = currentMinute(),
  maxLegs = 1500,
): Promise<{ legs: TradeLeg[]; truncated: boolean }> {
  const from = to - Math.min(days, 30) * DAY;
  const legs: TradeLeg[] = [];
  let cursor: string | undefined;
  do {
    const page = await cg<WalletTradesResponse>(`/onchain/networks/${NETWORK}/wallets/${wallet}/trades`, {
      from: isoMinute(from),
      to: isoMinute(to),
      per_page: 300,
      cursor,
    });
    legs.push(...page.data.map(parseLeg));
    cursor = page.meta.next_cursor ?? undefined;
  } while (cursor && legs.length < maxLegs);
  return { legs: legs.slice(0, maxLegs), truncated: Boolean(cursor) || legs.length > maxLegs };
}

function isoMinute(unix: number): string {
  return new Date(unix * 1000).toISOString().slice(0, 16);
}

// ---- token metadata --------------------------------------------------------------------

export interface TokenMeta {
  address: string;
  symbol: string;
  name: string;
  imageUrl?: string;
  decimals?: number;
}

interface MultiTokenResponse {
  data: { attributes: { address: string; symbol: string; name: string; image_url?: string | null; decimals?: number } }[];
}

const tokenCache = new Map<string, TokenMeta>();

export async function tokenMeta(addresses: string[]): Promise<Map<string, TokenMeta>> {
  const missing = [...new Set(addresses)].filter((a) => !tokenCache.has(a));
  for (let i = 0; i < missing.length; i += 30) {
    const chunk = missing.slice(i, i + 30);
    try {
      const res = await cg<MultiTokenResponse>(`/onchain/networks/${NETWORK}/tokens/multi/${chunk.join(",")}`);
      for (const t of res.data) {
        const a = t.attributes;
        tokenCache.set(a.address, {
          address: a.address,
          symbol: a.symbol,
          name: a.name,
          imageUrl: a.image_url && a.image_url !== "missing.png" ? a.image_url : undefined,
          decimals: a.decimals,
        });
      }
    } catch {
      // metadata is cosmetic; fall back to shortened addresses below
    }
  }
  const out = new Map<string, TokenMeta>();
  for (const a of addresses) {
    out.set(a, tokenCache.get(a) ?? { address: a, symbol: `${a.slice(0, 4)}…${a.slice(-4)}`, name: a });
  }
  return out;
}

// ---- reference pools -------------------------------------------------------------------

export interface RefPool {
  address: string;
  name: string;
  dex: string;
  reserveUsd: number;
}

interface PoolsResponse {
  data: {
    attributes: { address: string; name: string; reserve_in_usd: string | null };
    relationships: {
      base_token: { data: { id: string } };
      quote_token: { data: { id: string } };
      dex: { data: { id: string } };
    };
  }[];
}

/** "solana_<address>" -> "<address>" */
function idToAddress(id: string): string {
  return id.slice(id.indexOf("_") + 1);
}

const poolCache = new Map<string, Promise<RefPool[]>>();

const SOL_USDC: RefPool[] = [
  { address: "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE", name: "SOL / USDC", dex: "orca", reserveUsd: 0 },
  { address: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv", name: "SOL / USDC", dex: "raydium-clmm", reserveUsd: 0 },
  { address: "5rCf1DM8LjKTw4YqhnoLcngyZYeNnQqztScTogYHAS6", name: "SOL / USDC", dex: "meteora", reserveUsd: 0 },
];
const USDC_USDT: RefPool[] = [
  { address: "BZtgQEyS6eXUXicYPHecYQ7PybqodXQMvkjUbP4R8mUU", name: "USDC / USDT 0.01%", dex: "raydium-clmm", reserveUsd: 0 },
  { address: "23XoPQqGw9WMsLoqTu8HMzJLD6RnXsufbKyWPLJywsCT", name: "USDT / USDC", dex: "byreal", reserveUsd: 0 },
  { address: "32D4zRxNc1EssbJieVHfPhZM3rH6CzfUPrWUuWxD9prG", name: "USDC / USDT", dex: "meteora", reserveUsd: 0 },
  { address: "FpPP9PDMPSTEwpX1ykS5QEkA5MSrEuWzV55hoWG3pKoN", name: "USDT / USDC", dex: "zerofi", reserveUsd: 0 },
];
/**
 * Hand-checked deep pools for the majors. CoinGecko's top-pools list for USDC is crowded with
 * fake-token pools reporting billions in reserves, so the majors never rely on it.
 */
const CURATED: Record<string, RefPool[]> = {
  [SOL]: SOL_USDC,
  [USDC]: [...SOL_USDC, ...USDC_USDT],
  [USDT]: USDC_USDT,
};

/**
 * Candidate reference pools for `token`: curated pools for the majors; otherwise pools that pair
 * the token with SOL, USDC or USDT, in CoinGecko's volume+liquidity order. Reported reserves are
 * not trusted for ranking: fake-token pools inflate them (CoinGecko's automatic top pool for SOL is
 * a MONERO/SOL pool reporting $1.6B).
 */
export function referencePools(token: string): Promise<RefPool[]> {
  if (CURATED[token]) return Promise.resolve(CURATED[token]);
  let p = poolCache.get(token);
  if (!p) {
    p = (async () => {
      const res = await cg<PoolsResponse>(`/onchain/networks/${NETWORK}/tokens/${token}/pools`, { page: 1 });
      return res.data
        .filter((d) => {
          const base = idToAddress(d.relationships.base_token.data.id);
          const quote = idToAddress(d.relationships.quote_token.data.id);
          const other = base === token ? quote : base;
          return other !== token && TRUSTED_QUOTES.has(other);
        })
        .map((d) => ({
          address: d.attributes.address,
          name: d.attributes.name,
          dex: d.relationships.dex.data.id,
          reserveUsd: Number(d.attributes.reserve_in_usd ?? 0),
        }))
        .slice(0, 5);
    })().catch((e) => {
      poolCache.delete(token);
      throw e;
    });
    poolCache.set(token, p);
  }
  return p;
}

// ---- candles ---------------------------------------------------------------------------

type Candle = [ts: number, o: number, h: number, l: number, c: number, v: number];

interface OhlcvResponse {
  data: { attributes: { ohlcv_list: Candle[] } };
}

interface Series {
  /** Query upper bound (inclusive): every non-empty candle in [oldest, before] is present. */
  before: number;
  oldest: number;
  candles: Candle[]; // newest first
}

const seriesCache = new Map<string, Series[]>();
const SECOND_BATCH = 300;
const MINUTE_BATCH = 300;

/**
 * Latest candle that closed at or before `t`, for `token` priced in USD in `pool`.
 * Results are fetched in batches and reused for later lookups in the covered range.
 */
async function candleAtOrBefore(pool: string, token: string, res: Resolution, t: number): Promise<Candle | null> {
  const key = `${pool}|${token}|${res}`;
  const step = res === "1s" ? 1 : 60;
  // candle start must satisfy start + step <= t + 1, i.e. it closed before the trade second
  const lastStart = Math.floor((t + 1 - step) / step) * step;

  for (const s of seriesCache.get(key) ?? []) {
    if (s.before >= lastStart && s.oldest <= lastStart) {
      return s.candles.find((c) => c[0] <= lastStart) ?? null;
    }
  }
  const r = await cg<OhlcvResponse>(`/onchain/networks/${NETWORK}/pools/${pool}/ohlcv/${res === "1s" ? "second" : "minute"}`, {
    aggregate: 1,
    before_timestamp: lastStart,
    limit: res === "1s" ? SECOND_BATCH : MINUTE_BATCH,
    currency: "usd",
    token,
  });
  const candles = [...r.data.attributes.ohlcv_list].sort((a, b) => b[0] - a[0]).filter((c) => c[0] <= lastStart);
  if (candles.length) {
    const list = seriesCache.get(key) ?? [];
    list.push({ before: lastStart, oldest: candles[candles.length - 1][0], candles });
    seriesCache.set(key, list);
  }
  return candles[0] ?? null;
}

const SECOND_ACCEPT = 120;

/** Best reference from `pools`, preferring fresh 1s candles. Pools that do not hold `token` are skipped. */
async function bestFromPools(
  pools: { address: string; name: string; dex: string }[],
  token: string,
  timestamp: number,
  samePool: boolean,
): Promise<RefPrice | null> {
  const t = timestamp - 1; // strictly before the trade's own second
  let best: RefPrice | null = null;
  for (const pool of pools) {
    for (const res of ["1s", "1m"] as const) {
      let c: Candle | null;
      try {
        c = await candleAtOrBefore(pool.address, token, res, t);
      } catch (e) {
        if (e instanceof CoinGeckoError && e.status < 500 && e.status !== 429) break; // token not in this pool
        throw e;
      }
      if (!c || !(c[4] > 0)) continue;
      const close = c[0] + (res === "1s" ? 1 : 60);
      const ref: RefPrice = {
        priceUsd: c[4],
        poolAddress: pool.address,
        poolName: pool.name,
        dex: pool.dex,
        candleClose: close,
        resolution: res,
        stalenessSec: Math.max(0, timestamp - close),
        ...(samePool ? { samePool: true } : {}),
      };
      if (res === "1s" && ref.stalenessSec <= SECOND_ACCEPT) return ref;
      if (!best || ref.stalenessSec < best.stalenessSec) best = ref;
      if (res === "1m") break;
    }
    if (best && best.stalenessSec <= 60) return best;
  }
  return best;
}

/** Freshness beyond which an independent reference loses to the trade's own pre-trade candle. */
const INDEPENDENT_MAX_STALENESS = 300;

export const coingeckoOracle: PriceOracle = {
  async usdPriceBefore(token, timestamp, excludePools) {
    const independentPools = (await referencePools(token)).filter((p) => !excludePools.includes(p.address)).slice(0, 3);
    const independent = await bestFromPools(independentPools, token, timestamp, false);
    if (independent && independent.stalenessSec <= INDEPENDENT_MAX_STALENESS) return independent;

    // Long-tail tokens often trade in a single pool. Fall back to that pool's last candle that
    // closed before the fill: the pre-trade price the trader actually faced.
    const own = await bestFromPools(
      excludePools.map((address) => ({ address, name: "the trade's own pool (pre-trade)", dex: "same pool" })),
      token,
      timestamp,
      true,
    );
    if (own && (!independent || own.stalenessSec < independent.stalenessSec)) return own;
    return independent;
  },
};
