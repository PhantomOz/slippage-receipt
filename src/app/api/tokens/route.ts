import { tokenMeta } from "@/lib/coingecko";
import { POPULAR_TOKENS } from "@/lib/token-list";

/** Names and CoinGecko images for the /check picker. */
export async function GET() {
  // tokenMeta never throws: when CoinGecko fails it returns placeholders (name = mint, no image).
  const meta = await tokenMeta(POPULAR_TOKENS.map((t) => t.mint));
  let complete = true;
  const tokens = POPULAR_TOKENS.map((t) => {
    const m = meta.get(t.mint);
    const ok = Boolean(m?.imageUrl) && m!.name !== t.mint;
    if (!ok) complete = false;
    return { address: t.mint, symbol: t.symbol, name: ok ? m!.name : t.symbol, imageUrl: m?.imageUrl };
  });
  // Only cache a complete list; a degraded one would stick in browsers for an hour.
  return Response.json({ tokens }, { headers: { "cache-control": complete ? "public, max-age=3600" : "no-store" } });
}
