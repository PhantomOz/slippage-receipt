import { PARTNERS } from "@/lib/brand";

/** Credits for the services Slipwise runs on, with their official logos, unmodified and linked. */
export function PartnerStrip({ compact = false }: { compact?: boolean }) {
  const h = compact ? 18 : 24;
  return (
    <div className={`flex flex-wrap items-center ${compact ? "gap-x-6 gap-y-3" : "justify-center gap-x-10 gap-y-5"}`}>
      {PARTNERS.map((p) => (
        <a
          key={p.name}
          href={p.href}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-2 text-xs text-zinc-400 transition hover:text-zinc-100"
          title={p.label}
        >
          <span>{p.label.replace(p.name === "CoinGecko" ? "CoinGecko API" : p.name, "").trim()}</span>
          {/* eslint-disable-next-line @next/next/no-img-element -- official logo files, shown unmodified */}
          <img
            src={p.logo}
            alt={p.name === "CoinGecko" ? "CoinGecko API" : p.name}
            style={{ height: p.kind === "lockup" ? h : h + 2, width: "auto" }}
            className={p.kind === "mark" ? "rounded-full" : ""}
            referrerPolicy="no-referrer"
          />
          {p.kind === "mark" && <span className="font-medium text-zinc-200">{p.name}</span>}
        </a>
      ))}
    </div>
  );
}
