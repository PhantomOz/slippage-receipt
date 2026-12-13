"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { summarize } from "@/lib/engine";
import type { ReportEvent } from "@/lib/report-events";
import type { MevCheck } from "@/lib/sandwich";
import type { MeasuredSwap } from "@/lib/types";

export type StartInfo = Extract<ReportEvent, { type: "start" }>;
export type Phase = "idle" | "loading" | "streaming" | "done" | "error";

/** Streams GET /api/report and accumulates the receipt. */
export function useReport() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string>();
  const [start, setStart] = useState<StartInfo>();
  const [swaps, setSwaps] = useState<MeasuredSwap[]>([]);
  const [mev, setMev] = useState<Record<string, MevCheck>>({});
  const [doneInfo, setDoneInfo] = useState<{ apiCalls: number; ms: number }>();
  const abortRef = useRef<AbortController | null>(null);

  const run = useCallback(async (wallet: string, days: number, to?: number) => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setPhase("loading");
    setError(undefined);
    setStart(undefined);
    setSwaps([]);
    setMev({});
    setDoneInfo(undefined);

    const qs = new URLSearchParams({ wallet, days: String(days) });
    if (to) qs.set("to", String(to));
    try {
      const res = await fetch(`/api/report?${qs}`, { signal: ac.signal });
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
          else if (e.type === "mev-pending")
            setMev((prev) => ({ ...prev, ...Object.fromEntries(e.txHashes.map((h) => [h, { txHash: h, verdict: "unknown", note: "checking…" } as MevCheck])) }));
          else if (e.type === "mev") setMev((prev) => ({ ...prev, [e.check.txHash]: e.check }));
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

  const tokens = useMemo(() => new Map((start?.tokens ?? []).map((t) => [t.address, t])), [start]);
  const sorted = useMemo(() => [...swaps].sort((a, b) => b.timestamp - a.timestamp), [swaps]);
  const totals = useMemo(() => summarize(swaps), [swaps]);

  return { phase, error, start, swaps, sorted, totals, tokens, doneInfo, mev, run };
}
