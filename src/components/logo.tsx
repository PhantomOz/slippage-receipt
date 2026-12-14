import { useId } from "react";
import { PRODUCT } from "@/lib/brand";

/** Slipwise mark: a receipt slip with a torn edge and a falling price line, on the Solana gradient. */
export function SlipwiseLogo({ size = 28, withWordmark = true }: { size?: number; withWordmark?: boolean }) {
  // Unique per instance: a gradient defined inside a hidden copy would blank out every other copy.
  const grad = `sw-grad-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <span className="inline-flex items-center gap-2">
      <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label={PRODUCT}>
        <defs>
          <linearGradient id={grad} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#9945FF" />
            <stop offset="1" stopColor="#14F195" />
          </linearGradient>
        </defs>
        <rect width="32" height="32" rx="8" fill={`url(#${grad})`} />
        <path d="M9 6h14v18l-2.33 2-2.34-2-2.33 2-2.33-2-2.34 2L9 24z" fill="#0b0b10" />
        <path d="M12 11.5l3.2 3.2 2.3-2.3 2.5 4.6" fill="none" stroke={`url(#${grad})`} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M12 20h8" stroke="#3f3f46" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      {withWordmark && <span className="text-lg font-semibold tracking-tight text-zinc-50">{PRODUCT}</span>}
    </span>
  );
}
