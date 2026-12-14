import { PartnerStrip } from "@/components/partner-strip";

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-white/5">
      <div className="mx-auto w-full max-w-5xl space-y-4 px-4 py-8">
        <PartnerStrip compact />
        <p className="text-xs text-zinc-500">
          Not financial advice. Costs are estimates from public pool data. Slipwise is independent and not affiliated with
          Solana, Jupiter or CoinGecko.
        </p>
      </div>
    </footer>
  );
}
