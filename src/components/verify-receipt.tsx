"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { Attribution, Methodology, Receipt, TradeList } from "@/components/receipt-app";
import { useReport } from "@/hooks/use-report";
import { shortAddr, solscanTx, time } from "@/lib/format";
import { receiptDigest, type StampFields } from "@/lib/stamp";

interface StampRecord {
  signature: string;
  fields: StampFields;
  signer: string;
  blockTime: number | null;
}

type Verdict = { kind: "pending" } | { kind: "match" } | { kind: "differs"; recomputed: string };

export function VerifyReceipt({ params }: { params: Promise<{ sig: string }> }) {
  const { sig } = use(params);
  const [stamp, setStamp] = useState<StampRecord>();
  const [loadError, setLoadError] = useState<string>();
  const [verdict, setVerdict] = useState<Verdict>({ kind: "pending" });
  const { phase, error, start, swaps, sorted, totals, tokens, doneInfo, mev, run } = useReport();

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await fetch(`/api/stamp/${sig}`);
      const body = await res.json();
      if (cancelled) return;
      if (!res.ok) return setLoadError(body.error ?? "Could not load stamp");
      setStamp(body);
      void run(body.fields.wallet, body.fields.days, body.fields.to);
    })();
    return () => {
      cancelled = true;
    };
  }, [sig, run]);

  useEffect(() => {
    if (phase !== "done" || !stamp) return;
    let cancelled = false;
    const f = stamp.fields;
    void receiptDigest(f.wallet, f.days, f.to, swaps).then((h) => {
      if (!cancelled) setVerdict(h === f.h ? { kind: "match" } : { kind: "differs", recomputed: h });
    });
    return () => {
      cancelled = true;
    };
  }, [phase, stamp, swaps]);

  const f = stamp?.fields;
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:py-14">
      <Link href="/" className="font-mono text-xs uppercase tracking-[0.2em] text-amber-400">
        ← Slippage Receipt
      </Link>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Stamped receipt</h1>

      {loadError && <p className="mt-6 rounded-lg border border-red-900 bg-red-950/50 p-3 text-red-300">{loadError}</p>}
      {!stamp && !loadError && <p className="mt-6 text-zinc-400">Reading the stamp from Solana…</p>}

      {stamp && f && (
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <Fact label="On-chain memo" value={`$${f.cost.toFixed(2)} on $${f.vol.toFixed(2)} · ${f.bps.toFixed(1)} bps · ${f.n} fills`} />
          <Fact
            label="Signed by"
            value={stamp.signer === f.wallet ? `${shortAddr(f.wallet)} (the wallet owner)` : `${shortAddr(stamp.signer)} (not the owner)`}
            tone={stamp.signer === f.wallet ? "good" : "bad"}
          />
          <Fact
            label="Window"
            value={`${f.days}d ending ${time(f.to)}`}
            href={solscanTx(stamp.signature)}
            hrefLabel={stamp.blockTime ? `stamped ${time(stamp.blockTime)} ↗` : "Solscan ↗"}
          />
        </div>
      )}

      {stamp && (
        <div
          className={`mt-4 rounded-xl border p-4 text-sm ${
            verdict.kind === "match"
              ? "border-emerald-900 bg-emerald-950/40 text-emerald-300"
              : verdict.kind === "differs"
                ? "border-amber-900 bg-amber-950/40 text-amber-200"
                : "border-zinc-800 bg-zinc-900/60 text-zinc-400"
          }`}
        >
          {verdict.kind === "pending" && "Re-pricing the same window from CoinGecko data to check the stamp…"}
          {verdict.kind === "match" &&
            `Verified ✓ Re-computed from CoinGecko data just now: the digest of all ${totals.swapsMeasured} counted fills matches the stamp (h=${f!.h}).`}
          {verdict.kind === "differs" &&
            `Does not match. The stamp says h=${f!.h}, re-computing gives h=${verdict.recomputed}. Either the receipt was edited before stamping, or the underlying data was backfilled since.`}
        </div>
      )}

      {error && <p className="mt-6 rounded-lg border border-red-900 bg-red-950/50 p-3 text-red-300">{error}</p>}

      {phase !== "idle" && phase !== "error" && (
        <section className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,380px)_1fr]">
          <Receipt start={start} totals={totals} received={swaps.length} phase={phase} tokens={tokens} doneInfo={doneInfo} mev={mev} />
          <TradeList swaps={sorted} tokens={tokens} mev={mev} />
        </section>
      )}
      <Methodology />
      <Attribution />
    </main>
  );
}

function Fact({
  label,
  value,
  tone,
  href,
  hrefLabel,
}: {
  label: string;
  value: string;
  tone?: "good" | "bad";
  href?: string;
  hrefLabel?: string;
}) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
      <div className="text-xs uppercase tracking-wide text-zinc-500">{label}</div>
      <div className={`mt-1 font-mono text-sm ${tone === "good" ? "text-emerald-300" : tone === "bad" ? "text-red-300" : ""}`}>{value}</div>
      {href && (
        <a href={href} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs text-zinc-400 underline">
          {hrefLabel}
        </a>
      )}
    </div>
  );
}
