"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { VersionedTransaction } from "@solana/web3.js";
import { useEffect, useState } from "react";
import { TokenIcon, TokenLabel } from "@/components/token-icon";
import { amount, shortAddr, solscanTx, usd } from "@/lib/format";
import type { PricedPoint } from "@/lib/predict";

interface Token {
  address: string;
  symbol: string;
  imageUrl?: string;
}

interface Fill {
  status: "landed";
  amountIn: number;
  amountOut: number;
  costUsd?: number;
  costBps?: number;
  blockTime: number;
  note?: string;
}

type Leg =
  | { kind: "idle" }
  | { kind: "working"; step: string; signature?: string }
  | { kind: "landed"; signature: string; fill: Fill }
  | { kind: "error"; message: string; signature?: string };

const pct = (bps: number) => `${(bps / 100).toFixed(Math.abs(bps) >= 100 ? 1 : 2)}%`;
const b64ToBytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Swap on /check with the predicted settings, then measure the real fill against the prediction. */
export function SwapPanel({
  tokenIn,
  tokenOut,
  total,
  slippageBps,
  full,
  half,
  splitHelps,
}: {
  tokenIn: Token;
  tokenOut: Token;
  total: number;
  slippageBps: number;
  full: PricedPoint;
  half?: PricedPoint;
  splitHelps: boolean;
}) {
  const { publicKey, sendTransaction } = useWallet();
  const { connection } = useConnection();
  const { setVisible } = useWalletModal();
  const [mode, setMode] = useState<"full" | "split">(splitHelps && half ? "split" : "full");
  const [legs, setLegs] = useState<Leg[]>([{ kind: "idle" }, { kind: "idle" }]);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  const plan = mode === "split" && half ? [total / 2, total / 2] : [total];
  const predicted = mode === "split" && half ? half : full;
  const started = legs.some((l) => l.kind !== "idle");

  const firstDone = legs[0].kind === "landed" ? legs[0].fill.blockTime : undefined;
  useEffect(() => {
    if (!firstDone || plan.length < 2 || legs[1].kind !== "idle") return;
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, [firstDone, plan.length, legs]);

  const setLeg = (i: number, l: Leg) => setLegs((prev) => prev.map((x, j) => (j === i ? l : x)));

  async function swap(i: number) {
    if (!publicKey) return setVisible(true);
    const owner = publicKey.toBase58();
    let signature: string | undefined;
    try {
      setLeg(i, { kind: "working", step: "Getting a fresh route from Jupiter…" });
      const res = await fetch("/api/swap", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ in: tokenIn.address, out: tokenOut.address, amount: plan[i], slippageBps, account: owner }),
      });
      const built = await res.json();
      if (!res.ok) throw new Error(built.error ?? `Swap request failed (${res.status})`);

      setLeg(i, {
        kind: "working",
        step: `Approve in your wallet: ≈${amount(built.expectedOut)} ${tokenOut.symbol}, at least ${amount(built.minOut)}`,
      });
      const tx = VersionedTransaction.deserialize(b64ToBytes(built.transaction));
      signature = await sendTransaction(tx, connection);

      setLeg(i, { kind: "working", step: "Waiting for the swap to land…", signature });
      const qs = new URLSearchParams({
        sig: signature,
        owner,
        in: tokenIn.address,
        out: tokenOut.address,
        exactIn: String(built.amountIn),
        pools: built.pools.join(","),
      });
      for (let t = 0; t < 45; t++) {
        await new Promise((r) => setTimeout(r, 2000));
        const check = await fetch(`/api/fill?${qs}`);
        const body = await check.json().catch(() => ({}));
        if (!check.ok || body.status === "pending") continue;
        if (body.status === "failed") throw new Error(body.error);
        setLeg(i, { kind: "landed", signature, fill: body as Fill });
        return;
      }
      throw new Error("Sent, but not confirmed after 90 seconds. Check Solscan before trying again.");
    } catch (e) {
      const raw = (e as Error).message || String(e);
      const message = /reject|denied|cancel/i.test(raw) ? "You cancelled in your wallet. Nothing was sent." : raw;
      setLeg(i, { kind: "error", message, signature });
    }
  }

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 text-sm">
      <div className="flex items-center gap-2 font-medium">
        <span className="flex -space-x-1.5">
          <TokenIcon symbol={tokenIn.symbol} src={tokenIn.imageUrl} size={20} />
          <TokenIcon symbol={tokenOut.symbol} src={tokenOut.imageUrl} size={20} />
        </span>
        Swap with these settings
      </div>
      <p className="mt-1 text-zinc-400">
        Jupiter&apos;s best route at {pct(slippageBps)} slippage instead of a loose 5%. Your wallet signs and sends the
        transaction; tokens go straight between your wallet and the pools. No app fee. After it lands we price the real
        fill against CoinGecko and compare it with the prediction.
      </p>

      {splitHelps && half && (
        <div className="mt-3 flex flex-wrap gap-2">
          {(["split", "full"] as const).map((m) => (
            <button
              key={m}
              type="button"
              disabled={started}
              onClick={() => setMode(m)}
              className={`rounded-full border px-3 py-1 text-xs disabled:opacity-50 ${
                mode === m ? "border-sol-purple bg-sol-purple/15 text-violet-200" : "border-zinc-700 text-zinc-400"
              }`}
            >
              {m === "split" ? `2 halves, ~${pct(half.costBps)} each (recommended)` : `All at once, ~${pct(full.costBps)}`}
            </button>
          ))}
        </div>
      )}

      <div className="mt-3 space-y-3">
        {plan.map((amt, i) => {
          const leg = legs[i];
          const waitLeft = i === 1 && firstDone ? Math.max(0, firstDone + 120 - now) : 0;
          const blocked = i === 1 && legs[0].kind !== "landed";
          return (
            <div key={i} className="rounded-lg border border-zinc-800 p-3">
              {leg.kind === "landed" ? (
                <LegResult leg={leg} tokenIn={tokenIn} tokenOut={tokenOut} predicted={predicted} />
              ) : (
                <>
                  <button
                    onClick={() => swap(i)}
                    disabled={leg.kind === "working" || blocked}
                    className="w-full btn-sol rounded-lg px-4 py-2 font-medium disabled:opacity-40"
                  >
                    {leg.kind === "working"
                      ? leg.step
                      : !publicKey && i === 0
                        ? "Connect wallet to swap"
                        : `${plan.length > 1 ? (i === 0 ? "First half: " : "Second half: ") : ""}Swap ${amount(amt)} ${tokenIn.symbol} → ${tokenOut.symbol}`}
                  </button>
                  {blocked && <p className="mt-2 text-xs text-zinc-500">Unlocks after the first half lands.</p>}
                  {i === 1 && !blocked && waitLeft > 0 && leg.kind === "idle" && (
                    <p className="mt-2 text-xs text-zinc-400">
                      Suggested: wait {Math.floor(waitLeft / 60)}:{String(waitLeft % 60).padStart(2, "0")} so arbitrage can pull the
                      price back. You&apos;ll get a fresh quote either way.
                    </p>
                  )}
                  {leg.kind === "error" && (
                    <p className="mt-2 text-red-300">
                      {leg.message}{" "}
                      {leg.signature && (
                        <a className="underline" href={solscanTx(leg.signature)} target="_blank" rel="noreferrer">
                          Solscan ↗
                        </a>
                      )}
                    </p>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
      {publicKey && <p className="mt-2 text-xs text-zinc-500">Connected as {shortAddr(publicKey.toBase58())}</p>}
    </div>
  );
}

function LegResult({
  leg,
  tokenIn,
  tokenOut,
  predicted,
}: {
  leg: Extract<Leg, { kind: "landed" }>;
  tokenIn: Token;
  tokenOut: Token;
  predicted: PricedPoint;
}) {
  const f = leg.fill;
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-emerald-300">Swapped ✓</span>
        <a className="text-xs underline text-zinc-400" href={solscanTx(leg.signature)} target="_blank" rel="noreferrer">
          Solscan ↗
        </a>
      </div>
      <div className="mt-1 font-mono text-zinc-300">
        {amount(f.amountIn)} <TokenLabel symbol={tokenIn.symbol} src={tokenIn.imageUrl} /> → {amount(f.amountOut)}{" "}
        <TokenLabel symbol={tokenOut.symbol} src={tokenOut.imageUrl} />
      </div>
      {f.costBps !== undefined && f.costUsd !== undefined ? (
        <div className="mt-2 grid grid-cols-2 gap-2 font-mono">
          <div className="rounded bg-zinc-950 p-2">
            <div className="text-[11px] text-zinc-500">Predicted</div>
            <div>{pct(predicted.costBps)}</div>
          </div>
          <div className="rounded bg-zinc-950 p-2">
            <div className="text-[11px] text-zinc-500">You paid</div>
            <div className="text-orange-300">
              {pct(f.costBps)} · {usd(f.costUsd, 2)}
            </div>
          </div>
        </div>
      ) : (
        <p className="mt-2 text-xs text-zinc-500">{f.note ?? "Cost not measured yet."}</p>
      )}
      <p className="mt-2 text-[11px] text-zinc-500">Priced against the last CoinGecko candle before the block, as on your receipt.</p>
    </div>
  );
}
