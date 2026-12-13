"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Transaction } from "@solana/web3.js";
import Link from "next/link";
import { useState } from "react";
import type { StartInfo } from "@/hooks/use-report";
import { shortAddr, solscanTx } from "@/lib/format";
import { fieldsToParams, memoText, stampFields } from "@/lib/stamp";
import type { MeasuredSwap, ReportTotals } from "@/lib/types";

type State =
  | { kind: "idle" }
  | { kind: "working"; step: string }
  | { kind: "stamped"; signature: string }
  | { kind: "error"; message: string };

/** Signs a Memo transaction that records the receipt (totals + digest of every counted fill) on Solana. */
export function StampButton({ start, swaps, totals }: { start: StartInfo; swaps: MeasuredSwap[]; totals: ReportTotals }) {
  const { publicKey, sendTransaction } = useWallet();
  const { connection } = useConnection();
  const { setVisible } = useWalletModal();
  const [state, setState] = useState<State>({ kind: "idle" });
  const [preview, setPreview] = useState<string>();

  const isOwner = publicKey?.toBase58() === start.wallet;

  async function stamp() {
    if (!publicKey) return setVisible(true);
    try {
      setState({ kind: "working", step: "Building transaction…" });
      const fields = await stampFields(start.wallet, start.days, start.to, swaps, totals);
      setPreview(memoText(fields));
      const res = await fetch(`/api/actions/stamp?${fieldsToParams(fields)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ account: publicKey.toBase58() }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message ?? `Stamp request failed (${res.status})`);
      const tx = Transaction.from(Uint8Array.from(atob(body.transaction), (c) => c.charCodeAt(0)));

      setState({ kind: "working", step: "Approve in your wallet…" });
      const signature = await sendTransaction(tx, connection);

      setState({ kind: "working", step: "Waiting for confirmation…" });
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const check = await fetch(`/api/stamp/${signature}`);
        if (check.ok) return setState({ kind: "stamped", signature });
      }
      // Sent but not seen yet: still give the link, the verify page will pick it up.
      setState({ kind: "stamped", signature });
    } catch (e) {
      setState({ kind: "error", message: (e as Error).message });
    }
  }

  if (state.kind === "stamped") {
    return (
      <div className="rounded-xl border border-emerald-900 bg-emerald-950/40 p-4 text-sm">
        <div className="font-medium text-emerald-300">Stamped on Solana ✓</div>
        <p className="mt-1 text-zinc-400">Anyone can open the link below and re-verify this receipt against the same data.</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <Link href={`/r/${state.signature}`} className="rounded-lg bg-emerald-400 px-3 py-1.5 font-medium text-zinc-950">
            Open shareable receipt
          </Link>
          <a href={solscanTx(state.signature)} target="_blank" rel="noreferrer" className="rounded-lg border border-zinc-700 px-3 py-1.5">
            Solscan ↗
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 text-sm">
      <div className="font-medium">Stamp this receipt on Solana</div>
      <p className="mt-1 text-zinc-400">
        Your wallet signs a memo with these totals and a SHA-256 of every counted fill. It costs one network fee
        (~0.000005 SOL) and makes the receipt shareable and independently verifiable.
      </p>
      {publicKey && !isOwner && (
        <p className="mt-2 text-amber-300/90">
          Only the wallet this receipt is for ({shortAddr(start.wallet)}) can stamp it. You&apos;re connected as{" "}
          {shortAddr(publicKey.toBase58())}.
        </p>
      )}
      <button
        onClick={stamp}
        disabled={state.kind === "working" || (Boolean(publicKey) && !isOwner) || totals.swapsMeasured === 0}
        className="mt-3 w-full rounded-lg bg-zinc-100 px-4 py-2 font-medium text-zinc-950 hover:bg-white disabled:opacity-40"
      >
        {state.kind === "working" ? state.step : publicKey ? "Stamp on Solana" : "Connect wallet to stamp"}
      </button>
      {state.kind === "error" && <p className="mt-2 text-red-300">{state.message}</p>}
      {preview && <p className="mt-2 break-all font-mono text-[11px] text-zinc-500">memo: {preview}</p>}
    </div>
  );
}
