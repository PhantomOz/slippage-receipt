"use client";

import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { SlipwiseLogo } from "@/components/logo";

const LINKS = [
  { href: "/check", label: "Predict & swap" },
  { href: "/receipt", label: "Receipt" },
];

/** Logo, navigation and the wallet button, on every page. */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-white/5 bg-[#0b0b10]/80 backdrop-blur">
      <div className="mx-auto flex w-full max-w-5xl items-center gap-3 px-4 py-3">
        <Link href="/" aria-label="Slipwise home" className="shrink-0">
          <SlipwiseLogo />
        </Link>
        <Suspense fallback={<NavLinks path="" />}>
          <ActiveNav />
        </Suspense>
        <div className="ml-auto shrink-0">
          <WalletMultiButton className="wallet-sol" />
        </div>
      </div>
    </header>
  );
}

function ActiveNav() {
  return <NavLinks path={usePathname()} />;
}

function NavLinks({ path }: { path: string }) {
  return (
    <nav className="ml-2 flex min-w-0 gap-1 overflow-x-auto text-sm">
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className={`whitespace-nowrap rounded-full px-3 py-1.5 ${
            path.startsWith(l.href) ? "bg-white/10 text-zinc-50" : "text-zinc-400 hover:text-zinc-100"
          }`}
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
