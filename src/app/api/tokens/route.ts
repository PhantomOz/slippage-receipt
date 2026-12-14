import { tokenMeta } from "@/lib/coingecko";
import { POPULAR_TOKENS } from "@/lib/token-list";

/** Names and CoinGecko images for the /check picker. */
export async function GET() {
  try {
    const meta = await tokenMeta(POPULAR_TOKENS.map((t) => t.mint));
    const tokens = POPULAR_TOKENS.map((t) => {
      const m = meta.get(t.mint);
      return { address: t.mint, symbol: t.symbol, name: m?.name ?? t.symbol, imageUrl: m?.imageUrl };
    });
    return Response.json({ tokens }, { headers: { "cache-control": "public, max-age=3600" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
