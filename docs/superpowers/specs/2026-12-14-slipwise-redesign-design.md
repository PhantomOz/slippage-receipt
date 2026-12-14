# Slipwise redesign — design

## Intent

The product grew from a receipt into three parts (predict, swap, receipt), and the site
doesn't look like it belongs on Solana: no token icons, no logos for the services it runs on,
stock styling. Judges should see within seconds that this is a Solana trading tool and what
it does. The product is renamed **Slipwise**.

Tagline (proposal): *Know what your Solana swaps really cost — before and after.*

## Approaches considered

1. Restyle in place (header, colours, icons, partner strip). ~half a day. Doesn't fix the
   "what is this?" first impression.
2. **Restyle + a real home page (chosen).** Same as 1, plus a landing page showing
   Predict → Swap → Receipt. A few hours more; the demo script needs updating.
3. Full overhaul with a new design system. Best result but too risky before the deadline.

## Goals

- **Name:** Slipwise everywhere the user sees a name: page titles and metadata, header,
  share image, blink card title, README.
- **Home page `/`:** hero with tagline and two calls to action ("Predict a swap",
  "Get your receipt"); three steps (Predict → Swap → Receipt) with one real example
  from our own data, dated (the 9.886 SOL → Punch trade: cost 5.5% on pumpswap; half-size
  Jupiter quote cheaper). Partner strip.
- **Receipt moves to `/receipt`.** `/?wallet=…` redirects to `/receipt?wallet=…` so old links,
  the README and blinks keep working.
- **Header on every page:** Slipwise logo + wordmark, nav (Predict & swap, Receipt), wallet button.
- **Look:** Solana purple `#9945FF` → green `#14F195` gradient for primary buttons and accents,
  replacing the yellow. Near-black background. The cream receipt slip stays (it's the one
  distinctive visual).
- **Token icons** next to every token symbol: receipt, fill list, `/check` form, ladder,
  swap panel, verify page. Source: CoinGecko `tokens/multi` `image_url` (already fetched,
  not yet passed to the UI). Fallback: a lettered circle.
- **Token picker on `/check`:** a list of common Solana tokens with icons (SOL, USDC, USDT,
  JUP, BONK, WIF, JTO, PYTH, RAY…), plus "paste a mint address".
- **Partner strip** (footer + home): real logos, no emoji.
  - Solana and Jupiter marks: the SOL and JUP token images served by CoinGecko's API.
    If the official Solana brand page becomes reachable, use its logomark instead.
  - CoinGecko and GeckoTerminal: logos from CoinGecko's official brand kit
    (CG-GT Logos.zip, needs download approval), unmodified, linked to coingecko.com /
    geckoterminal.com.
  - Wording follows each guide and claims no partnership: "Built on Solana",
    "Routes by Jupiter", "Price data by CoinGecko API", "On-chain data by GeckoTerminal".
    CoinGecko not the most prominent mark on the page.
- **Slipwise logo:** an original SVG mark + wordmark drawn in code.

## Non-goals

- DEX logos (no official source found): venues stay as names.
- Changing the on-chain stamp memo format (would break verification of existing stamps).
- Renaming the GitHub repo or the Vercel project. The URL slippage-receipt.vercel.app stays;
  a slipwise.vercel.app alias is added if free.

## Anti-goals

- Emoji or look-alike/redrawn partner logos.
- Made-up numbers on the home page: every figure comes from real data, with its date.
- Breaking existing links: `/?wallet=`, `/r/<sig>`, `/actions.json`, the stamp blink.
- Implying CoinGecko, Jupiter or Solana endorse the product.

## Constraints

- Deadline ~2026-12-16 01:00; the demo video still has to be recorded afterwards.
- Next.js 16 App Router, Tailwind 4, existing components: restyle and extend, don't rewrite.
- Tests, type-check and lint stay green; redeploy to Vercel and check every page live.

## Left to the builder

Fonts and spacing, exact component structure, icon caching, the token-picker list contents,
how the home page example is laid out, and the logo's exact shape.
