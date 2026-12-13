import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { shortAddr } from "@/lib/format";
import { readStamp } from "@/lib/solana";

/** Square receipt card used as the blink icon. `/api/og/default` gives the generic card. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/og/[sig]">) {
  const { sig } = await ctx.params;
  const stamp = sig === "default" ? null : await readStamp(sig).catch(() => null);
  const f = stamp?.fields;

  const rows: [string, string][] = f
    ? [
        ["WALLET", shortAddr(f.wallet)],
        ["WINDOW", `last ${f.days}d`],
        ["FILLS PRICED", String(f.n)],
        ["VOLUME", `$${f.vol.toFixed(2)}`],
      ]
    : [
        ["EVERY SWAP", "priced"],
        ["AGAINST", "independent pools"],
        ["ONE SECOND", "before the fill"],
      ];

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#09090b", padding: 60 }}>
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            background: "#fafaf7",
            color: "#18181b",
            padding: "48px 56px",
            fontFamily: "monospace",
            fontSize: 34,
          }}
        >
          <div style={{ display: "flex", justifyContent: "center", fontSize: 44, fontWeight: 700, letterSpacing: 6 }}>
            SLIPPAGE RECEIPT
          </div>
          <div style={{ display: "flex", borderTop: "4px dashed #a1a1aa", margin: "28px 0" }} />
          {rows.map(([k, v]) => (
            <div key={k} style={{ display: "flex", justifyContent: "space-between", margin: "6px 0" }}>
              <span style={{ color: "#52525b" }}>{k}</span>
              <span>{v}</span>
            </div>
          ))}
          <div style={{ display: "flex", borderTop: "4px dashed #a1a1aa", margin: "28px 0" }} />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
            <span style={{ fontWeight: 700 }}>HIDDEN COST</span>
            <span style={{ fontSize: 76, fontWeight: 700 }}>{f ? `$${f.cost.toFixed(2)}` : "$?.??"}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", color: "#52525b" }}>
            {f ? `${f.bps.toFixed(1)} bps of volume` : "what did your swaps cost?"}
          </div>
          <div style={{ display: "flex", flex: 1 }} />
          <div style={{ display: "flex", justifyContent: "center", fontSize: 24, color: "#71717a" }}>
            {f ? "stamped on Solana · price data by CoinGecko API" : "price data by CoinGecko API"}
          </div>
        </div>
      </div>
    ),
    { width: 800, height: 800, headers: { "cache-control": "public, max-age=3600" } },
  );
}
