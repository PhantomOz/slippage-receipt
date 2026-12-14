# Slipwise Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rename the product to Slipwise and make it look like a Solana app: home page, shared header, Solana colours, real token icons, token picker, partner strip with real logos.

**Architecture:** Restyle the existing Next.js App Router pages and add a home page. The receipt moves from `/` to `/receipt` (old `/?wallet=` links redirect via `next.config.ts`). Token icons use the `imageUrl` CoinGecko already returns. Partner logos: CoinGecko/GeckoTerminal files from CoinGecko's official brand kit in `public/brand/`, Solana and Jupiter marks as CoinGecko serves them for the SOL and JUP tokens.

**Tech Stack:** Next.js 16.5.1 (App Router, cacheComponents), React 19, Tailwind 4, Solana wallet adapter, vitest.

**Spec:** `docs/superpowers/specs/2026-12-14-slipwise-redesign-design.md`

## Global Constraints

- Name: **Slipwise**. Tagline: *Know what your Solana swaps really cost — before and after.*
- Colours: Solana purple `#9945FF` → green `#14F195` gradient for primary buttons and accents; no yellow/amber primary. Near-black background. Cream receipt slip (`.receipt`) stays.
- No emoji, no redrawn or recoloured partner logos. Partner wording exactly: "Built on Solana", "Routes by Jupiter", "Price data by CoinGecko API" (links https://www.coingecko.com/en/api), "On-chain data by GeckoTerminal" (links https://www.geckoterminal.com). CoinGecko is not the most prominent mark. No "partner"/"endorsed" wording.
- Home-page figures only from real data, each dated.
- Do not change `MEMO_PREFIX` (`slippage-receipt v1`) or anything in `src/lib/stamp.ts`.
- Links that must keep working: `/?wallet=…&days=…`, `/r/<sig>`, `/actions.json`, `/api/actions/*`, `/check?in&out&amount`.
- `pnpm test`, `npx tsc --noEmit -p .`, `pnpm lint` stay green after every task.
- zsh: never rely on unquoted `$VAR` word-splitting in shell commands.

## Review Focus

1. A token whose `imageUrl` is missing or fails to load → shows a lettered circle, never a broken image (Task 2 test).
2. A pasted mint that isn't in the picker list → still predicts and swaps as before (Task 5 test).
3. `/?wallet=X&days=7` → 307/308 to `/receipt?wallet=X&days=7` with both params; `/` without `wallet` shows the home page (Task 3 check).
4. Narrow screens (390px wide): header, picker and partner strip don't overflow horizontally (Task 7 check).
5. Wallet connected in the header is the same wallet the swap panel and stamp button see (one provider; Task 4 check).

---

### Task 1: Brand assets

**Files:**
- Create: `public/brand/coingecko.svg`, `public/brand/geckoterminal.svg` (or `.png` if the kit has no SVG), unmodified from the kit
- Create: `src/lib/brand.ts`
- Test: `src/lib/__tests__/brand.test.ts`

**Interfaces:**
- Produces: `PARTNERS: { name: "Solana" | "Jupiter" | "CoinGecko" | "GeckoTerminal"; label: string; href: string; logo: string }[]` in `src/lib/brand.ts`; `TAGLINE: string`; `PRODUCT = "Slipwise"`.

- [ ] **Step 1:** Download `CG-GT Logos.zip` (URL from the brand kit page https://brand.coingecko.com/resources/brand-kit) into a new empty scratch dir, `unzip -l` it, and pick the CoinGecko and GeckoTerminal logos that suit a dark background. Copy only those two files to `public/brand/`. Report the file names and sizes to the user.
- [ ] **Step 2:** Get the SOL (`So11111111111111111111111111111111111111112`) and JUP (`JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN`) `image_url` from CoinGecko `tokens/multi` (via `tokenMeta` in a tsx one-off with `--env-file=.env.local`); never print the API key.
- [ ] **Step 3: Write failing test** `brand.test.ts`: `PARTNERS` has the four names in order Solana, Jupiter, CoinGecko, GeckoTerminal; labels equal the four Global Constraints strings; every `href` starts with `https://`; CoinGecko/GeckoTerminal `logo` starts with `/brand/`; Solana/Jupiter `logo` equals the URLs from Step 2; no label matches `/partner|endors/i`.
- [ ] **Step 4:** Run `pnpm test brand` → FAIL. Implement `src/lib/brand.ts`. Run → PASS.
- [ ] **Step 5:** Commit `feat: brand constants and partner logos`.

### Task 2: Logo, token icon and partner strip components

**Files:**
- Create: `src/components/logo.tsx` — `SlipwiseLogo({ size?: number; withWordmark?: boolean })`: original inline SVG mark (a receipt slip with a torn edge and a downward slope line, purple→green gradient) + "Slipwise" wordmark.
- Create: `src/components/token-icon.tsx` — `TokenIcon({ symbol: string; src?: string; size?: number })`.
- Create: `src/components/partner-strip.tsx` — `PartnerStrip({ compact?: boolean })` renders `PARTNERS`.
- Test: `src/components/__tests__/token-icon.test.tsx` (add `@testing-library/react` + `jsdom` dev deps if not present; set `// @vitest-environment jsdom` in the file).

**Interfaces:**
- Consumes: `PARTNERS` (Task 1).
- Produces: `SlipwiseLogo`, `TokenIcon`, `PartnerStrip`, and `tokenInitial(symbol: string): string` (first alphanumeric character uppercased, `"?"` if none) exported from `token-icon.tsx`.

- [ ] **Step 1: Failing tests:** `tokenInitial("usdc") === "U"`, `tokenInitial("$WIF") === "W"`, `tokenInitial("…") === "?"`; `TokenIcon` without `src` renders the initial and no `<img>`; with `src`, firing `error` on the `<img>` swaps it for the initial.
- [ ] **Step 2:** Run → FAIL. Implement (plain `<img>` with `alt=""`, `loading="lazy"`, `referrerPolicy="no-referrer"`, one eslint-disable for `@next/next/no-img-element`; partner logos at fixed height, original colours, each wrapped in a link to its `href`). Run → PASS.
- [ ] **Step 3:** Commit `feat: Slipwise logo, token icon, partner strip`.

### Task 3: Theme, header, routes, rename

**Files:**
- Modify: `src/app/globals.css` (CSS vars `--sol-purple: #9945FF; --sol-green: #14F195;`, utility classes `.btn-sol` (gradient bg, dark text) and `.text-sol` (gradient text); background `#0b0b10`)
- Create: `src/components/site-header.tsx` — `SiteHeader({ active?: "home" | "check" | "receipt" })`: logo → `/`, links "Predict & swap" (`/check`), "Receipt" (`/receipt`), `WalletMultiButton` restyled with the gradient.
- Delete: `src/components/site-nav.tsx` (replace its uses)
- Create: `src/app/receipt/page.tsx` (renders `ReceiptApp`, metadata title `Receipt · Slipwise`)
- Modify: `next.config.ts` — `redirects()` with `{ source: "/", has: [{ type: "query", key: "wallet" }], destination: "/receipt", permanent: false }`
- Modify: `src/components/receipt-app.tsx`, `trade-check.tsx`, `verify-receipt.tsx` — use `SiteHeader`; replace amber accents/buttons with Solana styles; receipt slip title `SLIPWISE RECEIPT`; `Attribution` replaced by `<PartnerStrip compact />`.
- Modify names: `src/app/layout.tsx` metadata (`Slipwise: what your Solana swaps really cost`), `src/app/check/page.tsx` (`Predict & swap · Slipwise`), `src/app/r/[sig]/page.tsx` (`Stamped receipt · Slipwise`), `src/app/api/og/[sig]/route.tsx` (`SLIPWISE RECEIPT`), `src/app/api/actions/receipt/[sig]/route.ts` (titles `Slipwise receipt · …`, `externalLink` → `/receipt?wallet=…&days=7`), `src/app/api/actions/stamp/route.ts` (`Stamp a Slipwise receipt…`), `src/app/api/stamp/[sig]/route.ts` error text (`No Slipwise receipt memo…`).

**Interfaces:**
- Consumes: `SlipwiseLogo`, `PartnerStrip` (Task 2).
- Produces: `SiteHeader`, `/receipt` route, `.btn-sol`, `.text-sol`.

- [ ] **Step 1:** Implement the above. `/` temporarily still renders the old receipt until Task 6.
- [ ] **Step 2:** `pnpm test && npx tsc --noEmit -p . && pnpm lint` → all pass; `grep -rn "Slippage Receipt" src` → no matches.
- [ ] **Step 3:** Build + start on port 3077; `curl -sI "localhost:3077/?wallet=z4aZwWzMYMEDG3Dc24j8CJnomKXct5VEwyzqBX7x9qX&days=7"` → 307 with `location: /receipt?wallet=…&days=7`; `curl -s -o /dev/null -w "%{http_code}" localhost:3077/receipt` → 200; `/actions.json` → 200.
- [ ] **Step 4:** Commit `feat: Slipwise name, header, Solana theme, receipt at /receipt`.

### Task 4: Token icons everywhere

**Files:**
- Modify: `src/components/receipt-app.tsx` (trade rows, worst fills, detail lines), `src/components/trade-check.tsx` (estimate header, ladder), `src/components/swap-panel.tsx` (buttons, result), `src/components/verify-receipt.tsx` (via shared components)

**Interfaces:**
- Consumes: `TokenIcon`; token images from `tokens: Map<string, TokenInfo>` (`imageUrl`) in the receipt and `tokenIn/tokenOut.imageUrl` in the `/api/predict` response (add `imageUrl?: string` to the client `TokenMeta` interface in `trade-check.tsx` and to `swap-panel.tsx`'s `Token`).
- Produces: `TokenLabel({ symbol, src })` = icon + bold symbol, exported from `token-icon.tsx`.

- [ ] **Step 1:** Implement; icons 16px inline in text rows, 20px in headers.
- [ ] **Step 2:** Checks pass; browser check on `/receipt?wallet=z4aZ…&days=7` and `/check?in=SOL&out=DYxN4rtm6pdVpW523M2Pn9Ero3Rm6Wu3ciN49BcRpump&amount=9.886`: icons render for SOL, USDC and Punch; connecting no wallet shows a single "Select Wallet" in the header and "Connect wallet to swap" in the panel (Review Focus 5).
- [ ] **Step 3:** Commit `feat: token icons`.

### Task 5: Token picker on /check

**Files:**
- Create: `src/lib/token-list.ts` — `POPULAR_TOKENS: { symbol: string; mint: string }[]` for SOL, USDC, USDT, JUP, BONK, WIF, JTO, PYTH, RAY (mints verified against CoinGecko `tokens/multi`: the returned symbol must match).
- Create: `src/app/api/tokens/route.ts` — `GET` → `{ tokens: { address, symbol, name, imageUrl? }[] }` for `POPULAR_TOKENS` via `tokenMeta`, `cache-control: public, max-age=3600`.
- Create: `src/components/token-picker.tsx` — `TokenPicker({ value: string; onChange(v: string): void; label: string })`: button showing icon + symbol (or shortened mint), dropdown of popular tokens, and a text field "Paste a mint address".
- Modify: `src/components/trade-check.tsx` — replace the two text inputs.
- Test: `src/lib/__tests__/token-list.test.ts`, `src/components/__tests__/token-picker.test.tsx`

**Interfaces:**
- Consumes: `TokenIcon`; `/api/predict` (unchanged, accepts symbols or mints).
- Produces: `POPULAR_TOKENS`, `/api/tokens`, `TokenPicker`.

- [ ] **Step 1: Failing tests:** `POPULAR_TOKENS` has 9 entries, unique mints, each mint matches `/^[1-9A-HJ-NP-Za-km-z]{32,44}$/`, first three are SOL, USDC, USDT; `TokenPicker` given a pasted mint not in the list calls `onChange` with that mint unchanged (Review Focus 2); choosing "JUP" calls `onChange("JUP")`.
- [ ] **Step 2:** Run → FAIL. Implement. Run → PASS.
- [ ] **Step 3:** Browser: the two examples ("10 SOL → USDC", Punch) still fill the pickers and predict.
- [ ] **Step 4:** Commit `feat: token picker with icons`.

### Task 6: Home page

**Files:**
- Modify: `src/app/page.tsx` → `HomePage` server component (metadata from layout)
- Create: `src/components/home.tsx`

**Interfaces:**
- Consumes: `SiteHeader`, `SlipwiseLogo`, `TokenIcon`, `PartnerStrip`, `TAGLINE`.

Content (exact figures, real data, dated):
- Hero: `TAGLINE`; sub-line "Slipwise prices every swap against CoinGecko market data: what your next trade will cost, a safer way to make it, and what your past trades really cost."; buttons "Predict a swap" (`/check`, `.btn-sol`) and "Get your receipt" (`/receipt`).
- Three step cards: **1 Predict** — "Jupiter's live route at four sizes, priced against CoinGecko." **2 Swap** — "Your wallet signs; best route at a safe slippage; no app fee." **3 Receipt** — "Every past swap priced one second before it landed, checked for sandwich bots, with advice."
- Example block titled "A real trade": 9.886 SOL → Punch on pumpswap, 2026-12-13 15:25 UTC, cost **5.5% ($31.37)**; Jupiter quote at 16:20 UTC: **1.3% ($7.56)** at full size, **0.55%** at half size; link "Try it" → `/check?in=SOL&out=DYxN4rtm6pdVpW523M2Pn9Ero3Rm6Wu3ciN49BcRpump&amount=9.886`. SOL and Punch icons (fetched from `/api/tokens`-style `tokenMeta` on the server, or the client `TokenIcon` with fallback).
- `<PartnerStrip />` (full size).

- [ ] **Step 1:** Implement. `/` without `wallet` renders the home page.
- [ ] **Step 2:** Checks pass; browser screenshot of `/` at desktop width.
- [ ] **Step 3:** Commit `feat: Slipwise home page`.

### Task 7: Docs, deploy, live check

**Files:**
- Modify: `README.md` — title `# Slipwise`, intro uses the tagline, links `/receipt?wallet=…`, new screenshots `docs/screenshot-home.png`, refreshed `docs/screenshot-receipt.png` and `docs/screenshot-check.png`, a short "Logos and attribution" note (sources and the no-endorsement statement).
- Modify: scratch demo script `/private/tmp/claude-501/s/176886668963/scratchpad/demo-script.md` — opens on the home page; uses `/receipt` URLs.

- [ ] **Step 1:** Browser at 390px width: `/`, `/check`, `/receipt` show no horizontal scroll (Review Focus 4).
- [ ] **Step 2:** Commit, push, `pnpm dlx vercel@latest deploy --prod --yes --scope phantomozs-projects`; if `slipwise.vercel.app` is free, `vercel alias set <deployment-url> slipwise.vercel.app --scope phantomozs-projects`.
- [ ] **Step 3:** Live: `/` 200, `/receipt?wallet=…` streams a report, `/?wallet=…` redirects, `/check` predicts, `/actions.json` 200, `/api/og/<existing stamp sig>` renders if a stamp exists.
- [ ] **Step 4:** Commit `docs: Slipwise README and screenshots`.
