"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { summarize } from "@/lib/engine";
import { amount, bps, geckoPool, shortAddr, solscanTx, time, usd } from "@/lib/format";
import type { ReportEvent, TokenInfo } from "@/lib/report-events";
import type { MeasuredSwap, RefPrice } from "@/lib/types";

type StartInfo = Extract<ReportEvent, { type: "start" }>;
type Phase = "idle" | "loading" | "streaming" | "done" | "error";

const DAY_OPTIONS = [1, 7, 30];

export function ReceiptApp() {
  const { publicKey } = useWallet();
  const [wallet, setWallet] = useState("");
  const [days, setDays] = useState(7);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string>();
  const [start, setStart] = useState<StartInfo>();
  const [swaps, setSwaps] = useState<MeasuredSwap[]>([]);
  const [doneInfo, setDoneInfo] = useState<{ apiCalls: number; ms: number }>();
  const abortRef = useRef<AbortController | null>(null);

  const tokens = useMemo(() => new Map((start?.tokens ?? []).map((t) => [t.address, t])), [start]);

  const run = useCallback(async (addr: string, d: number) => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setPhase("loading");
    setError(undefined);
    setStart(undefined);
    setSwaps([]);
    setDoneInfo(undefined);
    const url = new URL(window.location.href);
    url.searchParams.set("wallet", addr);
    url.searchParams.set("days", String(d));
    window.history.replaceState(null, "", url);

    try {
      const res = await fetch(`/api/report?wallet=${encodeURIComponent(addr)}&days=${d}`, { signal: ac.signal });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Request failed (${res.status})`);
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        const batch: MeasuredSwap[] = [];
        for (const line of lines) {
          if (!line.trim()) continue;
          const e = JSON.parse(line) as ReportEvent;
          if (e.type === "start") {
            setStart(e);
            setPhase("streaming");
          } else if (e.type === "swap") batch.push(e.swap);
          else if (e.type === "done") {
            setDoneInfo(e);
            setPhase("done");
          } else if (e.type === "error") throw new Error(e.message);
        }
        if (batch.length) setSwaps((prev) => [...prev, ...batch]);
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError((e as Error).message);
      setPhase("error");
    }
  }, []);

  // Shareable links: ?wallet=...&days=...
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const w = p.get("wallet");
    const d = Number(p.get("days"));
    if (!w) return;
    const dd = DAY_OPTIONS.includes(d) ? d : 7;
    // URL params are external state read once after hydration
    void Promise.resolve().then(() => {
      setWallet(w);
      setDays(dd);
      return run(w, dd);
    });
  }, [run]);

  const useConnected = () => {
    if (!publicKey) return;
    const addr = publicKey.toBase58();
    setWallet(addr);
    void run(addr, days);
  };

  const sorted = useMemo(() => [...swaps].sort((a, b) => b.timestamp - a.timestamp), [swaps]);
  const totals = useMemo(() => summarize(swaps), [swaps]);
  const busy = phase === "loading" || phase === "streaming";

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:py-14">
      <header className="mb-8">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-amber-400">Solana execution-quality report</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">Slippage Receipt</h1>
        <p className="mt-3 max-w-2xl text-zinc-400">
          Every swap has a hidden cost: the gap between what you got and what the market price said you should get.
          Paste a wallet and we price each fill against an independent pool, one second before it landed.
        </p>
      </header>

      <form
        className="flex flex-col gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 sm:flex-row sm:items-center"
        onSubmit={(e) => {
          e.preventDefault();
          if (wallet.trim()) void run(wallet.trim(), days);
        }}
      >
        <input
          value={wallet}
          onChange={(e) => setWallet(e.target.value)}
          placeholder="Solana wallet address"
          spellCheck={false}
          className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2.5 font-mono text-sm outline-none focus:border-amber-400"
        />
        <div className="flex gap-1 rounded-lg border border-zinc-700 p-1">
          {DAY_OPTIONS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`rounded-md px-3 py-1.5 text-sm ${days === d ? "bg-zinc-200 text-zinc-950" : "text-zinc-400 hover:text-zinc-100"}`}
            >
              {d}d
            </button>
          ))}
        </div>
        <button
          type="submit"
          disabled={busy || !wallet.trim()}
          className="rounded-lg bg-amber-400 px-5 py-2.5 font-medium text-zinc-950 hover:bg-amber-300 disabled:opacity-50"
        >
          {busy ? "Printing…" : "Print receipt"}
        </button>
      </form>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-zinc-400">
        <WalletMultiButton style={{ height: 36, fontSize: 14, borderRadius: 8 }} />
        {publicKey && (
          <button type="button" onClick={useConnected} disabled={busy} className="underline decoration-zinc-600 underline-offset-4 hover:text-zinc-100">
            Use my connected wallet ({shortAddr(publicKey.toBase58())})
          </button>
        )}
      </div>

      {error && <p className="mt-6 rounded-lg border border-red-900 bg-red-950/50 p-3 text-red-300">{error}</p>}

      {phase !== "idle" && phase !== "error" && (
        <section className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,380px)_1fr]">
          <Receipt start={start} totals={totals} received={swaps.length} phase={phase} tokens={tokens} doneInfo={doneInfo} />
          <TradeList swaps={sorted} tokens={tokens} />
        </section>
      )}

      <Methodology />
      <Attribution />
    </main>
  );
}

// ---------------------------------------------------------------------------------------

function sym(tokens: Map<string, TokenInfo>, a?: string) {
  return a ? (tokens.get(a)?.symbol ?? shortAddr(a)) : "?";
}

function Receipt({
  start,
  totals,
  received,
  phase,
  tokens,
  doneInfo,
}: {
  start?: StartInfo;
  totals: ReturnType<typeof summarize>;
  received: number;
  phase: Phase;
  tokens: Map<string, TokenInfo>;
  doneInfo?: { apiCalls: number; ms: number };
}) {
  const progress = start ? Math.round((received / Math.max(1, start.analysed)) * 100) : 0;
  return (
    <div className="receipt self-start font-mono text-[13px] leading-relaxed text-zinc-900">
      <div className="text-center">
        <div className="text-lg font-bold tracking-widest">SLIPPAGE RECEIPT</div>
        <div className="text-zinc-500">{start ? shortAddr(start.wallet) : "…"} · last {start?.days ?? "…"}d</div>
        <div className="text-zinc-500">{new Date().toISOString().slice(0, 10)}</div>
      </div>
      <Rule />
      {!start ? (
        <div className="py-6 text-center text-zinc-500">fetching wallet trades…</div>
      ) : (
        <>
          <Row k="Transactions found" v={String(start.transactions)} />
          <Row k="Dust skipped (<$1)" v={String(start.dustSkipped)} />
          <Row k="Analysed" v={`${start.analysed}${start.capped ? " (most recent)" : ""}`} />
          <Row k="Priced so far" v={`${received}/${start.analysed}`} />
          {phase === "streaming" && (
            <div className="mt-2 h-1.5 w-full bg-zinc-200">
              <div className="h-full bg-zinc-900 transition-all" style={{ width: `${progress}%` }} />
            </div>
          )}
          <Rule />
          <Row k="Swaps counted" v={String(totals.swapsMeasured)} />
          <Row k="Excluded (see list)" v={String(totals.swapsExcluded)} />
          <Row k="Volume at market" v={usd(totals.volumeUsd, 2)} />
          <Rule />
          <div className="flex items-end justify-between">
            <span className="font-bold">HIDDEN COST</span>
            <span className={`text-2xl font-bold ${totals.costUsd < 0 ? "text-emerald-700" : ""}`}>{usd(totals.costUsd, 2)}</span>
          </div>
          <div className="text-right text-zinc-600">{bps(totals.costBps)} of volume</div>

          {totals.byDex.length > 0 && (
            <>
              <Rule />
              <div className="mb-1 font-bold">BY VENUE</div>
              {totals.byDex.slice(0, 6).map((d) => (
                <Row key={d.dex} k={`${d.dex} ×${d.swaps}`} v={`${usd(d.costUsd)} · ${d.costBps.toFixed(1)}bp`} />
              ))}
            </>
          )}
          {totals.worst.length > 0 && (
            <>
              <Rule />
              <div className="mb-1 font-bold">MOST EXPENSIVE FILLS</div>
              {totals.worst.map((w) => (
                <a key={w.txHash} href={solscanTx(w.txHash)} target="_blank" rel="noreferrer" className="flex justify-between gap-2 hover:underline">
                  <span className="truncate">
                    {sym(tokens, w.tokenIn)}→{sym(tokens, w.tokenOut)} {w.txHash.slice(0, 6)}
                  </span>
                  <span>{usd(w.costUsd!)}</span>
                </a>
              ))}
            </>
          )}
          <Rule />
          <div className="text-center text-[11px] text-zinc-500">
            {doneInfo ? `${doneInfo.apiCalls} CoinGecko calls · ${(doneInfo.ms / 1000).toFixed(1)}s` : "pricing…"}
            <br />
            Price data by CoinGecko API
          </div>
        </>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="truncate text-zinc-600">{k}</span>
      <span className="shrink-0">{v}</span>
    </div>
  );
}

function Rule() {
  return <div className="my-2 border-t border-dashed border-zinc-400" />;
}

// ---------------------------------------------------------------------------------------

function TradeList({ swaps, tokens }: { swaps: MeasuredSwap[]; tokens: Map<string, TokenInfo> }) {
  const [tab, setTab] = useState<"counted" | "excluded">("counted");
  const counted = swaps.filter((s) => s.status === "measured" && s.confidence !== "low");
  const excluded = swaps.filter((s) => !(s.status === "measured" && s.confidence !== "low"));
  const list = tab === "counted" ? counted : excluded;

  return (
    <div className="min-w-0">
      <div className="mb-3 flex gap-2 text-sm">
        {(["counted", "excluded"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-full px-3 py-1 ${tab === t ? "bg-zinc-200 text-zinc-950" : "border border-zinc-700 text-zinc-400"}`}
          >
            {t === "counted" ? `Counted (${counted.length})` : `Excluded (${excluded.length})`}
          </button>
        ))}
      </div>
      {tab === "excluded" && (
        <p className="mb-3 text-sm text-zinc-500">
          Not in the total: arbitrage loops, routes with several tokens in or out, likely bundled arbitrage, and trades
          with no fresh independent price. We show them rather than guess.
        </p>
      )}
      <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
        {list.length === 0 && <li className="p-4 text-sm text-zinc-500">Nothing here yet.</li>}
        {list.map((s) => (
          <TradeRow key={s.txHash} s={s} tokens={tokens} />
        ))}
      </ul>
    </div>
  );
}

function TradeRow({ s, tokens }: { s: MeasuredSwap; tokens: Map<string, TokenInfo> }) {
  const [open, setOpen] = useState(false);
  const cost = s.costUsd;
  return (
    <li>
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-zinc-900/60">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm">
            {s.status === "complex" ? (
              <span className="text-zinc-400">{s.legs.length}-leg transaction</span>
            ) : (
              <>
                {amount(s.amountIn!)} <b>{sym(tokens, s.tokenIn)}</b> → {amount(s.amountOut!)} <b>{sym(tokens, s.tokenOut)}</b>
              </>
            )}
          </div>
          <div className="truncate font-mono text-xs text-zinc-500">
            {time(s.timestamp)} · {s.dexes.join(" + ")}
          </div>
        </div>
        <div className="text-right">
          {cost !== undefined ? (
            <>
              <div className={`font-mono text-sm ${cost < 0 ? "text-emerald-400" : cost > 0 ? "text-amber-300" : ""}`}>{usd(cost)}</div>
              <div className="font-mono text-xs text-zinc-500">{bps(s.costBps!)}</div>
            </>
          ) : (
            <div className="text-xs text-zinc-500">{s.status === "complex" ? "complex" : "no price"}</div>
          )}
        </div>
        {s.confidence && <ConfidenceBadge c={s.confidence} />}
      </button>
      {open && <TradeDetail s={s} tokens={tokens} />}
    </li>
  );
}

function ConfidenceBadge({ c }: { c: "high" | "medium" | "low" }) {
  const cls = { high: "bg-emerald-950 text-emerald-300", medium: "bg-sky-950 text-sky-300", low: "bg-zinc-800 text-zinc-400" }[c];
  return <span className={`rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wide ${cls}`}>{c}</span>;
}

function TradeDetail({ s, tokens }: { s: MeasuredSwap; tokens: Map<string, TokenInfo> }) {
  return (
    <div className="space-y-3 bg-zinc-950/60 px-4 pb-4 pt-1 text-xs text-zinc-400">
      {s.note && <p className="text-amber-300/90">{s.note}</p>}
      {s.status === "measured" && (
        <div className="grid gap-x-6 gap-y-1 font-mono sm:grid-cols-2">
          <span>you gave: {amount(s.amountIn!)} {sym(tokens, s.tokenIn)} = {usd(s.valueInUsd!, 4)}</span>
          <span>you got: {amount(s.amountOut!)} {sym(tokens, s.tokenOut)} = {usd(s.valueOutUsd!, 4)}</span>
          <span>at market you&apos;d get: {amount(s.expectedOut!)} {sym(tokens, s.tokenOut)}</span>
          <span>shortfall: {amount(s.expectedOut! - s.amountOut!)} {sym(tokens, s.tokenOut)} = {usd(s.costUsd!, 4)}</span>
        </div>
      )}
      {(s.refIn || s.refOut) && (
        <div className="space-y-1">
          <div className="font-semibold text-zinc-300">Reference prices (independent pools, candle closed before the fill)</div>
          {s.refIn && <RefLine label={sym(tokens, s.tokenIn)} r={s.refIn} />}
          {s.refOut && <RefLine label={sym(tokens, s.tokenOut)} r={s.refOut} />}
        </div>
      )}
      <div className="space-y-1">
        <div className="font-semibold text-zinc-300">Legs</div>
        {s.legs.map((l, i) => (
          <div key={i} className="font-mono">
            {amount(l.fromAmount)} {sym(tokens, l.fromToken)} → {amount(l.toAmount)} {sym(tokens, l.toToken)} on{" "}
            <a className="underline" href={geckoPool(l.poolAddress)} target="_blank" rel="noreferrer">
              {l.dex} {shortAddr(l.poolAddress)}
            </a>
          </div>
        ))}
      </div>
      <a href={solscanTx(s.txHash)} target="_blank" rel="noreferrer" className="inline-block underline">
        View transaction on Solscan ↗
      </a>
    </div>
  );
}

function RefLine({ label, r }: { label: string; r: RefPrice }) {
  return (
    <div className="font-mono">
      {label} = {usd(r.priceUsd, r.priceUsd < 0.01 ? 8 : 4)} · {r.resolution} candle closed {time(r.candleClose)} ({r.stalenessSec}s before) ·{" "}
      <a className="underline" href={geckoPool(r.poolAddress)} target="_blank" rel="noreferrer">
        {r.poolName} on {r.dex}
      </a>
    </div>
  );
}

// ---------------------------------------------------------------------------------------

function Methodology() {
  return (
    <section className="mt-16 grid gap-6 text-sm text-zinc-400 sm:grid-cols-2">
      <div>
        <h2 className="mb-2 text-base font-semibold text-zinc-100">How a fill is priced</h2>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>Pull the wallet&apos;s swaps from CoinGecko&apos;s onchain wallet-trades feed and group legs by transaction, so a routed A→B→C swap counts once, as A→C.</li>
          <li>For each side, pick a reference pool that pairs the token with SOL, USDC or USDT and is <b>not</b> one of the pools the trade used. Those already contain your own impact.</li>
          <li>Read the close of that pool&apos;s last 1-second candle that ended <b>before</b> the fill (1-minute if no recent second data).</li>
          <li>Hidden cost = value of what you gave − value of what you got, both at those prices. It includes LP fees, price impact, routing loss and MEV.</li>
        </ol>
      </div>
      <div>
        <h2 className="mb-2 text-base font-semibold text-zinc-100">What we refuse to guess</h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li><b>High</b> confidence: both prices from 1-second candles ≤30s old. <b>Medium</b>: ≤5 min old. Older is <b>low</b> and left out of the total.</li>
          <li>Arbitrage loops and transactions with several tokens in or out are listed but not totalled.</li>
          <li>A multi-hop route that beats the market by &gt;50 bps is almost always bundled arbitrage, so it&apos;s flagged and left out.</li>
          <li>Negative cost means price improvement. It&apos;s kept, not clipped to zero.</li>
        </ul>
      </div>
    </section>
  );
}

function Attribution() {
  return (
    <footer className="mt-12 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-zinc-800 pt-6 text-xs text-zinc-500">
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" className="hover:text-zinc-300">
        Price data by <b>CoinGecko API</b>
      </a>
      <a href="https://www.geckoterminal.com" target="_blank" rel="noreferrer" className="hover:text-zinc-300">
        On-chain data provided by <b>GeckoTerminal</b>
      </a>
      <span>Not financial advice. Prices are estimates from public pool data.</span>
    </footer>
  );
}
