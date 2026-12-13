# Slippage Receipt

**What did your Solana swaps really cost?**

Paste a wallet (or connect one) and Slippage Receipt prices every swap against an independent market price taken **one second before the fill landed**. You get a receipt: the hidden cost in dollars and basis points, which venues and routes cost you most, and your most expensive fills, each traceable to the transaction and the candle behind it. You can then **stamp the receipt on Solana** and share a link anyone can re-verify.

Built for the Long Tail hackathon, Trading & Financial Markets track (CoinGecko × Superteam). The track's question: *are the numbers right, and is the risk handled?* The whole design is about that.

- Live app: https://slippage-receipt.vercel.app
- Try it: https://slippage-receipt.vercel.app/?wallet=z4aZwWzMYMEDG3Dc24j8CJnomKXct5VEwyzqBX7x9qX&days=7
- Demo video (3 min): _link_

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

Every row expands to show both reference pools (linked to GeckoTerminal), the candle close time and staleness, every leg, and the Solscan link.

![A fill expanded: reference candles, legs, shortfall](docs/screenshot-detail.png)

## How CoinGecko API is used

All market data comes from the CoinGecko Pro API (`x-cg-pro-api-key`), onchain endpoints on network `solana`:

| Endpoint | Used for |
|---|---|
| `GET /onchain/networks/solana/wallets/{address}/trades` | The wallet's swap legs (pool, DEX, amounts, tx signature, timestamp), paged by cursor in a ≤30-day window |
| `GET /onchain/networks/solana/tokens/{token}/pools` | Candidate reference pools per token (pair, DEX, reserves) |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/second` | 1-second USD candles for the reference price (`token=`, `currency=usd`, `before_timestamp`, batches of 300 reused across nearby trades) |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/minute` | 1-minute fallback |
| `GET /onchain/networks/solana/tokens/multi/{addresses}` | Token symbols and names |

Requests share an 8-wide concurrency cap with retry on 429/5xx. Candle batches and pool lists are cached, so 150 swaps typically cost ~120 calls. Results stream to the browser as each swap is priced. Data is attributed wherever it's shown ("Price data by CoinGecko API", "On-chain data provided by GeckoTerminal").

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
- **Solana Actions / blinks.** `/actions.json` maps `/r/*` to an Action, so a shared receipt link unfurls as a blink card (generated receipt image, totals) with **Check my wallet** and **Verify this receipt** buttons. The stamp itself is also an Action (`/api/actions/stamp`) returning the unsigned memo transaction.

<img src="docs/blink-card.png" alt="Blink card image" width="320">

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
src/lib/stamp.ts         memo format + receipt digest (pure, tested)
src/lib/solana.ts        memo transaction builder, on-chain stamp reader
src/app/api/report       streaming NDJSON report
src/app/api/actions      Solana Actions (stamp, receipt blink)
src/app/r/[sig]          verify page for stamped receipts
```

## Limits

- One CoinGecko window is at most 30 days; the 150 most recent swaps above $1 are priced per report.
- Cost includes LP fees: it measures total execution cost against the market, not slippage tolerance alone.
- Reference prices come from public pool candles. Very illiquid tokens can lack an independent pool, and those trades are excluded rather than estimated.
- If CoinGecko backfills candles after a receipt is stamped, re-verification can differ; the verify page says so instead of hiding it.

Not financial advice.
