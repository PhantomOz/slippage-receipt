"use client";

import { useCallback, useEffect, useState } from "react";
import { SwapPanel } from "@/components/swap-panel";
import { TokenIcon, TokenLabel } from "@/components/token-icon";
import { amount, geckoPool, shortAddr, time, usd } from "@/lib/format";
import type { PricedPoint } from "@/lib/predict";
import type { RefPrice } from "@/lib/types";

interface TokenMeta {
  address: string;
  symbol: string;
  imageUrl?: string;
}

interface CheckResult {
  tokenIn: TokenMeta;
  tokenOut: TokenMeta;
  amount: number;
  refIn: RefPrice;
  refOut: RefPrice;
  quotedAt: number;
  main: PricedPoint;
  ladder: PricedPoint[];
  suggestedSlippageBps: number;
  looseToleranceRiskUsd: number;
  suggestedToleranceRiskUsd: number;
  splitHelps: boolean;
  advice: string[];
}

const EXAMPLES = [
  { in: "SOL", out: "USDC", amount: "10", label: "10 SOL → USDC" },
  { in: "SOL", out: "DYxN4rtm6pdVpW523M2Pn9Ero3Rm6Wu3ciN49BcRpump", amount: "9.886", label: "9.9 SOL → Punch (memecoin)" },
];

const pct = (bps: number) => `${(bps / 100).toFixed(Math.abs(bps) >= 100 ? 1 : 2)}%`;

export function TradeCheck() {
  const [tokenIn, setTokenIn] = useState("SOL");
  const [tokenOut, setTokenOut] = useState("USDC");
  const [amt, setAmt] = useState("10");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<CheckResult>();

  const run = useCallback(async (i: string, o: string, a: string) => {
    setBusy(true);
    setError(undefined);
    const url = new URL(window.location.href);
    url.search = new URLSearchParams({ in: i, out: o, amount: a }).toString();
    window.history.replaceState(null, "", url);
    try {
      const res = await fetch(`/api/predict?${url.searchParams}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
      setResult(body);
    } catch (e) {
      setResult(undefined);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  // Links from a receipt row: /check?in=...&out=...&amount=...
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const i = p.get("in");
    const o = p.get("out");
    const a = p.get("amount");
    if (!i || !o || !a) return;
    void Promise.resolve().then(() => {
      setTokenIn(i);
      setTokenOut(o);
      setAmt(a);
      return run(i, o, a);
    });
  }, [run]);

  const input = "rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2.5 font-mono text-sm outline-none focus:border-sol-purple";

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:py-14">
      <header className="mb-8">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-sol-green">Predict & swap · next trade</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">What will this trade cost?</h1>
        <p className="mt-3 max-w-2xl text-zinc-400">
          Enter a swap before you make it. We take Jupiter&apos;s live route quote at four sizes and price each one against
          CoinGecko&apos;s market price, the same yardstick your receipt uses. You get the expected cost, whether splitting
          helps, and a safe slippage setting.
        </p>
      </header>

      <form
        className="grid gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 sm:grid-cols-[1fr_auto_1fr_8rem_auto] sm:items-center"
        onSubmit={(e) => {
          e.preventDefault();
          void run(tokenIn.trim(), tokenOut.trim(), amt.trim());
        }}
      >
        <input className={input} value={tokenIn} onChange={(e) => setTokenIn(e.target.value)} placeholder="SOL, USDC or mint" spellCheck={false} aria-label="Token you sell" />
        <span className="hidden text-center text-zinc-500 sm:block">→</span>
        <input className={input} value={tokenOut} onChange={(e) => setTokenOut(e.target.value)} placeholder="SOL, USDC or mint" spellCheck={false} aria-label="Token you buy" />
        <input className={input} value={amt} onChange={(e) => setAmt(e.target.value)} inputMode="decimal" placeholder="Amount" aria-label="Amount you sell" />
        <button type="submit" disabled={busy} className="btn-sol rounded-lg px-5 py-2.5 font-medium disabled:opacity-50">
          {busy ? "Quoting…" : "Predict cost"}
        </button>
      </form>
      <div className="mt-3 flex flex-wrap gap-3 text-sm text-zinc-400">
        <span>Try:</span>
        {EXAMPLES.map((x) => (
          <button
            key={x.label}
            type="button"
            className="underline decoration-zinc-600 underline-offset-4 hover:text-zinc-100"
            onClick={() => {
              setTokenIn(x.in);
              setTokenOut(x.out);
              setAmt(x.amount);
              void run(x.in, x.out, x.amount);
            }}
          >
            {x.label}
          </button>
        ))}
      </div>

      {error && <p className="mt-6 rounded-lg border border-red-900 bg-red-950/50 p-3 text-red-300">{error}</p>}

      {result && <Result r={result} />}
    </main>
  );
}

function Result({ r }: { r: CheckResult }) {
  const m = r.main;
  return (
    <section className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,380px)_1fr]">
      <div className="receipt w-full min-w-0 self-start font-mono text-[13px] leading-relaxed text-zinc-900">
        <div className="text-center">
          <div className="text-lg font-bold tracking-widest">COST ESTIMATE</div>
          <div className="flex items-center justify-center gap-1.5 text-zinc-500">
            <TokenIcon symbol={r.tokenIn.symbol} src={r.tokenIn.imageUrl} size={16} />
            {amount(r.amount)} {r.tokenIn.symbol} →
            <TokenIcon symbol={r.tokenOut.symbol} src={r.tokenOut.imageUrl} size={16} />
            {r.tokenOut.symbol}
          </div>
          <div className="text-zinc-500">quoted {time(r.quotedAt)}</div>
        </div>
        <div className="my-2 border-t border-dashed border-zinc-400" />
        <Line k="You send" v={`${amount(m.amountIn)} ${r.tokenIn.symbol}`} />
        <Line k="Worth at market" v={usd(m.valueInUsd, 2)} />
        <Line k="Route gives you" v={`${amount(m.amountOut)} ${r.tokenOut.symbol}`} />
        <Line k="Worth at market" v={usd(m.valueOutUsd, 2)} />
        <Line k="Jupiter impact est." v={pct(m.impactBps)} />
        <div className="my-2 border-t border-dashed border-zinc-400" />
        <div className="flex items-end justify-between">
          <span className="font-bold">EXPECTED COST</span>
          <span className="text-2xl font-bold">{usd(m.costUsd, 2)}</span>
        </div>
        <div className="text-right text-zinc-600">{pct(m.costBps)} all-in</div>
        <div className="my-2 border-t border-dashed border-zinc-400" />
        <Line k="Suggested slippage" v={pct(r.suggestedSlippageBps)} />
        <Line k="Bot risk at 5%" v={usd(r.looseToleranceRiskUsd, 2)} />
        <Line k={`Bot risk at ${pct(r.suggestedSlippageBps)}`} v={usd(r.suggestedToleranceRiskUsd, 2)} />
        <div className="my-2 border-t border-dashed border-zinc-400" />
        <div className="text-center text-[11px] text-zinc-500">
          Route: {m.route.join(" + ")}
          <br />
          Quotes by Jupiter · Price data by CoinGecko API
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-6">
        <div className="rounded-xl border border-sol-purple/40 bg-sol-purple/10 p-4">
          <div className="mb-2 text-xs font-semibold uppercase tracking-widest text-sol-green">What to do</div>
          <ul className="space-y-2 text-sm text-zinc-200">
            {r.advice.map((a, i) => (
              <li key={i} className="flex gap-2">
                <span className="text-sol-green">→</span>
                <span>{a}</span>
              </li>
            ))}
          </ul>
        </div>

        <SwapPanel
          key={r.quotedAt}
          tokenIn={r.tokenIn}
          tokenOut={r.tokenOut}
          total={r.amount}
          slippageBps={r.suggestedSlippageBps}
          full={m}
          half={r.ladder.find((p) => p.fraction === 0.5)}
          splitHelps={r.splitHelps}
        />

        <div>
          <div className="mb-2 text-sm font-semibold text-zinc-300">Cost by trade size</div>
          <div className="overflow-hidden rounded-xl border border-zinc-800">
          <table className="w-full table-fixed text-sm">
            <thead className="bg-zinc-900 text-left text-xs text-zinc-500">
              <tr>
                <th className="w-14 px-3 py-2 font-normal">Size</th>
                <th className="w-36 px-3 py-2 font-normal">You send</th>
                <th className="w-24 px-3 py-2 text-right font-normal">Cost</th>
                <th className="w-20 px-3 py-2 text-right font-normal">All-in</th>
                <th className="hidden px-3 py-2 font-normal sm:table-cell">Route</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800 font-mono">
              {r.ladder.map((p) => (
                <tr key={p.fraction} className={p.fraction === 1 ? "bg-sol-purple/10" : ""}>
                  <td className="px-3 py-2">{p.fraction}×</td>
                  <td className="truncate whitespace-nowrap px-3 py-2">
                    {amount(p.amountIn)} <TokenLabel symbol={r.tokenIn.symbol} src={r.tokenIn.imageUrl} size={14} />
                  </td>
                  <td className="px-3 py-2 text-right text-orange-300">{usd(p.costUsd, 2)}</td>
                  <td className="px-3 py-2 text-right">{pct(p.costBps)}</td>
                  <td className="hidden truncate px-3 py-2 text-xs text-zinc-500 sm:table-cell" title={p.route.join(" + ")}>
                    {p.route.join(" + ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>

        <div className="space-y-1 text-xs text-zinc-500">
          <div className="font-semibold text-zinc-400">Market prices (CoinGecko, last candle before the quote)</div>
          <RefLine sym={r.tokenIn.symbol} p={r.refIn} />
          <RefLine sym={r.tokenOut.symbol} p={r.refOut} />
          <p className="pt-2">
            A prediction, not a guarantee: the price can move before your trade lands, and other traders use the same pools.
          </p>
        </div>
      </div>
    </section>
  );
}

function Line({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="min-w-0 truncate text-zinc-600">{k}</span>
      <span className="shrink-0">{v}</span>
    </div>
  );
}

function RefLine({ sym, p }: { sym: string; p: RefPrice }) {
  return (
    <div className="font-mono">
      {sym} = ${p.priceUsd.toPrecision(6)} · {p.resolution} candle, {p.stalenessSec}s old ·{" "}
      <a className="underline" href={geckoPool(p.poolAddress)} target="_blank" rel="noreferrer">
        {p.poolName} on {p.dex}
      </a>{" "}
      ({shortAddr(p.poolAddress)})
    </div>
  );
}
