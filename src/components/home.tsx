import Link from "next/link";
import { PartnerStrip } from "@/components/partner-strip";
import { TokenIcon } from "@/components/token-icon";
import { TAGLINE } from "@/lib/brand";

// Images CoinGecko serves for these tokens (tokens/multi, 2026-12-14).
const SOL_IMG = "https://coin-images.coingecko.com/coins/images/21629/large/solana.jpg?1696520989";
const PUNCH_IMG = "https://assets.geckoterminal.com/834f02oc36g77fm2xe9m3ges9tni";
const TRY_URL = "/check?in=SOL&out=DYxN4rtm6pdVpW523M2Pn9Ero3Rm6Wu3ciN49BcRpump&amount=9.886";

const STEPS = [
  { n: "1", title: "Predict", body: "Jupiter's live route at four sizes, priced against CoinGecko.", href: "/check" },
  { n: "2", title: "Swap", body: "Your wallet signs; best route at a safe slippage; no app fee.", href: "/check" },
  {
    n: "3",
    title: "Receipt",
    body: "Every past swap priced one second before it landed, checked for sandwich bots, with advice.",
    href: "/receipt",
  },
];

export function Home() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4">
      <section className="py-16 sm:py-24">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-sol-green">Swap costs on Solana</p>
        <h1 className="mt-4 max-w-3xl text-4xl font-semibold leading-[1.1] tracking-tight sm:text-6xl">
          {TAGLINE.split(" — ")[0]} <span className="text-sol">— {TAGLINE.split(" — ")[1]}</span>
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-zinc-400">
          Slipwise prices every swap against CoinGecko market data: what your next trade will cost, a safer way to make
          it, and what your past trades really cost.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/check" className="btn-sol rounded-full px-6 py-3 font-medium">
            Predict a swap
          </Link>
          <Link href="/receipt" className="rounded-full border border-zinc-700 px-6 py-3 font-medium text-zinc-100 hover:border-zinc-500">
            Get your receipt
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {STEPS.map((s) => (
          <Link
            key={s.n}
            href={s.href}
            className="group rounded-2xl border border-white/5 bg-white/[0.03] p-5 transition hover:border-sol-purple/50 hover:bg-white/[0.05]"
          >
            <span className="btn-sol inline-flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold">{s.n}</span>
            <h2 className="mt-4 text-lg font-semibold">{s.title}</h2>
            <p className="mt-1 text-sm text-zinc-400">{s.body}</p>
          </Link>
        ))}
      </section>

      <section className="mt-16 rounded-2xl border border-white/5 bg-white/[0.03] p-6 sm:p-8">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">A real trade</p>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xl font-semibold sm:text-2xl">
          <TokenIcon symbol="SOL" src={SOL_IMG} size={28} />
          9.886 SOL
          <span className="text-zinc-500">→</span>
          <TokenIcon symbol="Punch" src={PUNCH_IMG} size={28} />
          Punch
          <span className="text-base font-normal text-zinc-500">on pumpswap</span>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <Figure label="What it cost" value="5.5%" note="$31.37 · filled 2026-12-13 15:25 UTC" tone="bad" />
          <Figure label="Jupiter quote, full size" value="1.3%" note="$7.56 · quoted 2026-12-13 16:20 UTC" />
          <Figure label="Jupiter quote, half size" value="0.55%" note="each half · same quote" tone="good" />
        </div>
        <p className="mt-5 max-w-2xl text-sm text-zinc-400">
          The receipt caught the expensive fill. Slipwise would have shown the cost before the trade and suggested splitting
          it.
        </p>
        <Link href={TRY_URL} className="mt-5 inline-block text-sm font-medium text-sol-green hover:underline">
          Try it with today&apos;s prices →
        </Link>
      </section>

      <section className="mt-16 pb-4 text-center">
        <p className="mb-6 font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">Built with</p>
        <PartnerStrip />
      </section>
    </main>
  );
}

function Figure({ label, value, note, tone }: { label: string; value: string; note: string; tone?: "good" | "bad" }) {
  const color = tone === "bad" ? "text-orange-300" : tone === "good" ? "text-sol-green" : "text-zinc-50";
  return (
    <div className="rounded-xl border border-white/5 bg-black/30 p-4">
      <div className="text-xs text-zinc-500">{label}</div>
      <div className={`mt-1 font-mono text-3xl font-semibold ${color}`}>{value}</div>
      <div className="mt-1 text-xs text-zinc-500">{note}</div>
    </div>
  );
}
