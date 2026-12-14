"use client";

import { useEffect, useRef, useState } from "react";
import { TokenIcon } from "@/components/token-icon";
import { POPULAR_TOKENS } from "@/lib/token-list";

interface Listed {
  address: string;
  symbol: string;
  name: string;
  imageUrl?: string;
}

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const FALLBACK: Listed[] = POPULAR_TOKENS.map((t) => ({ address: t.mint, symbol: t.symbol, name: t.symbol }));

// One request per page load, shared by both pickers.
let listPromise: Promise<Listed[]> | undefined;
function loadList(): Promise<Listed[]> {
  listPromise ??= fetch("/api/tokens")
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((b: { tokens: Listed[] }) => b.tokens)
    .catch(() => {
      listPromise = undefined;
      return FALLBACK;
    });
  return listPromise;
}

const short = (v: string) => `${v.slice(0, 4)}…${v.slice(-4)}`;

/** Token chooser: popular tokens with CoinGecko icons, or paste any mint. Emits a symbol or a mint. */
export function TokenPicker({
  value,
  onChange,
  label,
  known = [],
}: {
  value: string;
  onChange(v: string): void;
  label: string;
  /** Tokens the page has already resolved (e.g. a pasted mint after a prediction), so they show by name. */
  known?: { address: string; symbol: string; imageUrl?: string }[];
}) {
  const [list, setList] = useState<Listed[]>(FALLBACK);
  const [open, setOpen] = useState(false);
  const [paste, setPaste] = useState("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    void loadList().then((l) => live && setList(l));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const v = value.trim();
  const current =
    list.find((t) => t.symbol.toUpperCase() === v.toUpperCase() || t.address === v) ?? known.find((t) => t.address === v);
  const shown = current?.symbol ?? (MINT.test(v) ? short(v) : v || "Choose");

  const choose = (next: string) => {
    onChange(next);
    setOpen(false);
    setPaste("");
  };
  const pasted = paste.trim();

  return (
    <div ref={box} className="relative min-w-0">
      <button
        type="button"
        aria-label={`${label}: ${shown}`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-left text-sm hover:border-zinc-500"
      >
        <TokenIcon symbol={shown} src={current?.imageUrl} size={20} />
        <span className={`min-w-0 flex-1 truncate font-medium ${current ? "" : "font-mono"}`}>{shown}</span>
        <span className="text-zinc-500" aria-hidden>
          ▾
        </span>
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-full min-w-64 rounded-xl border border-zinc-700 bg-zinc-950 p-2 shadow-2xl">
          <ul role="listbox" aria-label={label} className="max-h-64 overflow-y-auto">
            {list.map((t) => (
              <li key={t.address}>
                <button
                  type="button"
                  role="option"
                  aria-selected={t === current}
                  onClick={() => choose(t.symbol)}
                  className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-white/5 ${
                    t === current ? "bg-white/10" : ""
                  }`}
                >
                  <TokenIcon symbol={t.symbol} src={t.imageUrl} size={22} />
                  <span className="font-medium">{t.symbol}</span>
                  <span className="min-w-0 truncate text-xs text-zinc-500">{t.name !== t.symbol ? t.name : ""}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-2 border-t border-zinc-800 pt-2">
            <input
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (pasted) choose(pasted);
                }
              }}
              placeholder="Paste a mint address"
              spellCheck={false}
              aria-label="Paste a mint address"
              className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 font-mono text-xs outline-none focus:border-sol-purple"
            />
            {pasted && (
              <button
                type="button"
                onClick={() => choose(pasted)}
                className="mt-1.5 w-full rounded-lg bg-white/10 px-2 py-1.5 text-xs hover:bg-white/15"
              >
                {MINT.test(pasted) ? `Use ${short(pasted)}` : "Use this"}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
