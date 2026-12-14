# Slipwise

**Know what your Solana swaps really cost — before and after.**

Your bank statement shows fees. Your swap history doesn't. Every Solana swap loses something between the market price and what you actually get: LP fees, price impact, bad routing, sandwich bots, a slippage setting left at 5%. Each loss is small, nobody shows it, and it adds up.

Slipwise does three things:

1. **Receipt (past trades).** Paste a wallet and every swap is priced against an independent market price taken **one second before the fill landed**. You get the hidden cost in dollars and basis points, by venue, with your most expensive fills, each traceable to the transaction and the candle behind it.
2. **Why, and what to change.** The most expensive fills are checked on-chain for **sandwich attacks**, and the receipt ends with plain-English advice: which trade dominated your cost and why, which venue is cheaper for the same pair, when to split orders.
3. **Prediction (next trade).** Enter a swap before you make it: Jupiter's live route is quoted at ¼, ½, 1× and 2× your size and priced against CoinGecko's market price. You get the expected all-in cost, whether splitting helps, and a safe slippage setting with what a loose one would expose you to.

You can also **stamp a receipt on Solana** and share a link anyone can re-verify.

Built for the Long Tail hackathon, Trading & Financial Markets track (CoinGecko × Superteam). The track's question: *are the numbers right, and is the risk handled?* The whole design is about that.

- Live app: https://slippage-receipt.vercel.app
- Receipt for a real wallet: https://slippage-receipt.vercel.app/receipt?wallet=z4aZwWzMYMEDG3Dc24j8CJnomKXct5VEwyzqBX7x9qX&days=7
- Predict a real trade: https://slippage-receipt.vercel.app/check?in=SOL&out=DYxN4rtm6pdVpW523M2Pn9Ero3Rm6Wu3ciN49BcRpump&amount=9.886
- Demo video (3 min): _link_

![Home page](docs/screenshot-home.png)

![Receipt and priced fills](docs/screenshot-receipt.png)

## Who it's for

Any Solana trader who routes through Jupiter, Raydium, Orca, Meteora or the long tail of AMMs. Explorers show what you got; nobody shows what you *should* have got. Slippage settings, MEV and bad routes cost real money, and it's invisible trade by trade. One receipt answers: *how much, where, and on which trades?*

## How a fill is priced

1. **Swaps.** CoinGecko's onchain wallet-trades feed returns every swap leg for the wallet. Legs are grouped by transaction signature, and intermediate tokens cancel, so a routed `BONK → SOL → USDC` counts once, as `BONK → USDC`. Arbitrage loops and transactions with several tokens in or out are listed but not priced.
2. **Reference pool.** SOL, USDC and USDT use hand-checked deep pools (Orca, Raydium, Meteora). Every other token gets candidate pools from CoinGecko's token-pools endpoint, filtered to pools pairing it with **SOL, USDC or USDT**, in CoinGecko's volume/liquidity order, always **excluding every pool the trade itself touched** (their price already contains the trader's own impact).
   - Why: the pool lists for majors are full of fake-token pools reporting billions in reserves (CoinGecko's automatic "most liquid pool" for SOL is a MONERO/SOL pool claiming $1.6B). Ranking by reported reserves would make every number wrong.
   - Long-tail tokens that trade in only one pool fall back to that pool's last candle *before* the fill: the pre-trade price the trader faced. These are capped at medium confidence.
3. **Reference price.** The close of that pool's last **1-second** candle that ended **before** the fill's second (no look-ahead). If the pool has no 1-second data within 2 minutes, the last 1-minute candle that ended before the fill. If neither pool has data, the next pool is tried; if none do, the trade is marked "no reference" instead of guessed.
4. **Cost.** `cost = amountIn × P_in − amountOut × P_out`, both at the reference prices, in USD and as bps of `amountIn × P_in`. It includes LP fees, price impact, routing loss and any MEV around the fill. Negative cost is price improvement and is kept, not clipped.

Worked example (from the test suite, checked against live data): a wallet sold **2.001785749 SOL for 165.502097 USDC** on Orca at 2026-11-12 07:10:28 UTC. The Raydium CLMM SOL/USDC 1-second candle that closed at 07:10:28 had close **82.72945898**. Value given = $165.6066, value received = $165.5021 → **hidden cost $0.1045, 6.3 bps**.

### Risk handling: what we refuse to count

| Case | What happens |
|---|---|
| Both reference candles 1s and ≤30s old | **high** confidence, counted |
| Reference ≤5 min old, 1m candles, or same-pool pre-trade candle | **medium**, counted |
| Gap above 200 bps measured against a reference older than 30s | **low**, not counted: can't separate slippage from the market moving |
| Older reference | **low**, shown, **not** in the total |
| Multi-hop route beating the market by >50 bps | almost always bundled arbitrage: flagged low, not counted |
| Arbitrage loops / several tokens in or out | listed as complex, not priced |
| Largest leg under $1 | skipped as dust (bot noise distorts bps) |
| No independent pool with data | "no reference", never guessed |

### Sandwich check

For the 8 most expensive counted fills (≥25 bps), the app fetches the fill's block from Solana RPC and lists every successful transaction that wrote to the same pool. A wallet that traded the pool both within 3 pool-transactions before and after the fill is a candidate. Shape alone isn't proof (market makers update quotes this way), so both of its transactions are fetched and the token flows confirmed: it must have **bought the token the victim bought** just before, then **sold at least half of it back** just after.

Tested on a real mainnet sandwich (slot 481067856, in the test suite): `E8gWE67W…` bought 414,988 tokens for 0.883 SOL, the victim bought 276,680 for 0.593 SOL at the worse price, and `E8gWE67W…` sold 386,078 for 0.807 SOL. "Clean" means no same-block sandwich was found, not a guarantee: bots that split the legs across wallets or blocks aren't caught. The bot's own profit isn't shown, because bots keep inventory and pay validator tips, so any per-trade P&L figure would be a guess.

Every row expands to show both reference pools (linked to GeckoTerminal), the candle close time and staleness, every leg, and the Solscan link.

![A fill expanded: reference candles, legs, shortfall](docs/screenshot-detail.png)

## Predicting the next trade

`/check` takes a pair and an amount: pick from popular tokens (SOL, USDC, USDT, JUP, BONK, WIF, JTO, PYTH, RAY, with CoinGecko icons) or paste any mint. It requests Jupiter quotes at 0.25×, 0.5×, 1× and 2× the size and prices each against the **same CoinGecko reference as the receipts** (last candle before now, curated or independent pools), so prediction and receipt use one yardstick.

- **Expected cost** = value sent − value received, at market, all-in.
- **Split advice** when half the size costs ≥20 bps less per unit.
- **Suggested slippage**: 0.3% floor for SOL/USDC/USDT pairs, 1% for others, plus half the quoted impact, capped at 5%. The page also shows the most a sandwich bot could take at 5% tolerance vs the suggested one.

**Swap with these settings.** `/check` can also execute the trade: `/api/swap` asks Jupiter for a fresh route at the suggested slippage and returns an unsigned transaction; the user's wallet signs and sends it. Funds never pass through the app and no app fee is added (Jupiter's platform-fee option is the obvious revenue model later). When splitting helps, the panel offers two half-size swaps and suggests waiting about two minutes between them. After each swap lands, `/api/fill` reads the transaction from Solana (`getTransaction`, pre/post balances), prices it against the same CoinGecko reference as a receipt, and shows **predicted vs actual cost**.

Every past fill has a **"What would this trade cost now?"** link that opens the same trade in `/check`. For example, the 9.886 SOL → Punch buy that cost 5.5% on pumpswap was quoted at 1.3–2.6% through Jupiter a few minutes later, and about half that per unit at half the size.

![Prediction](docs/screenshot-check.png)

## How CoinGecko API is used

All market data comes from the CoinGecko Pro API (`x-cg-pro-api-key`), onchain endpoints on network `solana`:

| Endpoint | Used for |
|---|---|
| `GET /onchain/networks/solana/wallets/{address}/trades` | The wallet's swap legs (pool, DEX, amounts, tx signature, timestamp), paged by cursor in a ≤30-day window |
| `GET /onchain/networks/solana/tokens/{token}/pools` | Candidate reference pools per token (pair, DEX, reserves) |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/second` | 1-second USD candles for the reference price (`token=`, `currency=usd`, `before_timestamp`, batches of 300 reused across nearby trades) |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/minute` | 1-minute fallback |
| `GET /onchain/networks/solana/tokens/multi/{addresses}` | Token symbols, names, decimals and icons |

Requests share an 8-wide concurrency cap with retry on 429/5xx. Candle batches and pool lists are cached, so 150 swaps typically cost ~120 calls. Results stream to the browser as each swap is priced. Data is attributed wherever it's shown ("Price data by CoinGecko API", "On-chain data by GeckoTerminal"), with the official logos in every page footer.

Code: [`src/lib/coingecko.ts`](src/lib/coingecko.ts) (client + oracle), [`src/lib/engine.ts`](src/lib/engine.ts) (grouping + pricing maths).

## How Solana is used

- **Onchain data.** Every number is derived from Solana swap transactions (via CoinGecko's onchain feed) and links to the transaction on Solscan.
- **Wallets.** Connect Phantom, Solflare, Backpack or any Wallet Standard wallet to load your own receipt.
- **Stamped receipts (Memo program).** The wallet owner signs a Solana transaction with one Memo instruction:

  ```
  slippage-receipt v1 w=<wallet> d=<days> to=<window end> n=<fills> vol=<usd> cost=<usd> bps=<bps> h=<sha256>
  ```

  `h` is a SHA-256 (128-bit prefix) over every counted fill's signature and cost. Only the wallet the receipt is for can stamp it (enforced server-side; the signer is shown on the verify page).
- **Verification.** `/r/<signature>` reads the memo from chain (raw JSON-RPC, so version-1 transactions work), re-runs the exact same window against CoinGecko, recomputes the digest and shows **Verified ✓** or what differs.
- **Swaps.** Jupiter-built versioned transactions signed by the user's wallet (wallet adapter), then measured from `getTransaction` once they land.
- **MEV check.** `getBlock` (account-level detail, version-1 transactions included) and `getTransaction` (pre/post token balances) to find and confirm sandwiches around your fills.
- **Solana Actions / blinks.** `/actions.json` maps `/r/*` to an Action, so a shared receipt link unfurls as a blink card (generated receipt image, totals) with **Check my wallet** and **Verify this receipt** buttons. The stamp itself is also an Action (`/api/actions/stamp`) returning the unsigned memo transaction.

<img src="docs/blink-card.png" alt="Blink card image" width="320">

## Logos and attribution

- CoinGecko API and GeckoTerminal logos: CoinGecko's official brand kit, used unmodified (`public/brand/`), linked to coingecko.com/en/api and geckoterminal.com.
- Solana, Jupiter and token icons: the images CoinGecko serves for each token (`tokens/multi` → `image_url`). A token without an image shows its initial instead.
- Slipwise is an independent project. It is not affiliated with or endorsed by Solana, Jupiter or CoinGecko.

## Run it locally

Requires Node 22+ and pnpm, plus a CoinGecko API key with onchain wallet-trades and second-level OHLCV access (Analyst plan or higher).

```sh
git clone https://github.com/PhantomOz/slippage-receipt && cd slippage-receipt
pnpm install
cp .env.example .env.local     # then set COINGECKO_PRO_API_KEY
pnpm dev                        # http://localhost:3000
```

| Variable | Required | Purpose |
|---|---|---|
| `COINGECKO_PRO_API_KEY` | yes | CoinGecko Pro API key (server-side only) |
| `SOLANA_RPC_URL` | no | RPC for building and reading stamp transactions (default: public mainnet) |
| `NEXT_PUBLIC_SOLANA_RPC` | no | RPC for the wallet adapter in the browser |
| `JUPITER_SWAP_URL` | no | Jupiter swap-transaction endpoint (default: `lite-api.jup.ag`, falling back to `api.jup.ag`) |
| `JUPITER_QUOTE_URL` | no | Jupiter quote endpoint (default: `lite-api.jup.ag`, falling back to `api.jup.ag`) |

Checks:

```sh
pnpm test                                   # engine + stamp unit tests (real-data fixture)
pnpm smoke <wallet> [days] [maxSwaps]       # live end-to-end pricing in the terminal
pnpm repro <wallet> [days]                  # runs a fixed window twice; digests must match
```

## Layout

```
src/lib/engine.ts        grouping legs into swaps, pricing, confidence, totals (pure, tested)
src/lib/coingecko.ts     CoinGecko client, reference-pool selection, candle lookup
src/lib/sandwich.ts      sandwich detection over block + transaction data (pure, tested on a real sandwich)
src/lib/advice.ts        plain-English advice from a receipt (pure, tested)
src/lib/predict.ts       pre-trade cost, split and slippage maths (pure, tested on real quotes)
src/lib/fill.ts          measure a landed swap from its transaction (pure, tested)
src/lib/jupiter.ts       Jupiter quote + unsigned swap transaction
src/lib/mev.ts           Solana RPC: block + transaction fetch for the MEV check
src/lib/stamp.ts         memo format + receipt digest (pure, tested)
src/lib/solana.ts        memo transaction builder, on-chain stamp reader
src/app/api/report       streaming NDJSON report
src/app/api/actions      Solana Actions (stamp, receipt blink)
src/app/api/predict      pre-trade prediction (Jupiter quotes × CoinGecko prices)
src/app/api/swap         build an unsigned Jupiter swap for the connected wallet
src/app/api/fill         price a landed swap: predicted vs actual
src/app/api/tokens       popular tokens with CoinGecko names and icons (picker)
src/app/page.tsx         home page
src/app/receipt          receipt page (old /?wallet= links redirect here)
src/app/check            prediction page + swap panel + token picker
src/app/r/[sig]          verify page for stamped receipts
src/lib/brand.ts         product name, tagline, partner credits
src/lib/token-list.ts    popular token mints for the picker
```

## Limits

- One CoinGecko window is at most 30 days; the 150 most recent swaps above $1 are priced per report.
- Cost includes LP fees: it measures total execution cost against the market, not slippage tolerance alone.
- Reference prices come from public pool candles. Very illiquid tokens can lack an independent pool, and those trades are excluded rather than estimated.
- If CoinGecko backfills candles after a receipt is stamped, re-verification can differ; the verify page says so instead of hiding it.

Not financial advice.
