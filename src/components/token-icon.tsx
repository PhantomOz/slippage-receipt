"use client";

import { useState } from "react";

/** First letter or digit of a symbol, uppercased; "?" when there is none. */
export function tokenInitial(symbol: string): string {
  const m = symbol.match(/[\p{L}\p{N}]/u);
  return m ? m[0].toUpperCase() : "?";
}

/** Token logo from CoinGecko, or a lettered circle if there is none or it fails to load. */
export function TokenIcon({ symbol, src, size = 16 }: { symbol: string; src?: string; size?: number }) {
  // Remember which URL failed, so a new src gets a fresh try.
  const [failedSrc, setFailedSrc] = useState<string>();
  const failed = failedSrc !== undefined && failedSrc === src;
  const box = { width: size, height: size, minWidth: size };
  if (!src || failed) {
    return (
      <span
        style={{ ...box, fontSize: Math.max(8, size * 0.5) }}
        className="inline-flex items-center justify-center rounded-full bg-zinc-700 font-semibold leading-none text-zinc-100"
        aria-hidden
      >
        {tokenInitial(symbol)}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- remote CoinGecko token images, many hosts
    <img
      src={src}
      alt=""
      style={box}
      loading="lazy"
      referrerPolicy="no-referrer"
      className="inline-block rounded-full bg-zinc-800 object-cover"
      onError={() => setFailedSrc(src)}
      // An image that failed before hydration never fires onError for React: catch it on attach.
      ref={(el) => {
        if (el?.complete && el.naturalWidth === 0) setFailedSrc(src);
      }}
    />
  );
}

/** Icon + bold symbol, for inline use in text rows. */
export function TokenLabel({ symbol, src, size = 16 }: { symbol: string; src?: string; size?: number }) {
  return (
    <span className="inline-flex items-center gap-1 align-[-0.2em]">
      <TokenIcon symbol={symbol} src={src} size={size} />
      <b>{symbol}</b>
    </span>
  );
}
