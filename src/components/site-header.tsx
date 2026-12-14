"use client";

import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { SlipwiseLogo } from "@/components/logo";

const LINKS = [
  { href: "/check", label: "Predict & swap", short: "Predict" },
  { href: "/receipt", label: "Receipt", short: "Receipt" },
];

/** Logo, navigation and the wallet button, on every page. */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-white/5 bg-[#0b0b10]/80 backdrop-blur">
      <div className="mx-auto flex w-full max-w-5xl items-center gap-2 px-4 py-3 sm:gap-3">
        <Link href="/" aria-label="Slipwise home" className="shrink-0">
          <span className="sm:hidden">
            <SlipwiseLogo withWordmark={false} />
          </span>
          <span className="hidden sm:inline">
            <SlipwiseLogo />
          </span>
        </Link>
        <Suspense fallback={<NavLinks path="" />}>
          <ActiveNav />
        </Suspense>
        <div className="wallet-sol ml-auto shrink-0">
          <WalletMultiButton />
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
    <nav className="flex min-w-0 gap-0.5 overflow-x-auto text-sm sm:ml-2 sm:gap-1">
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className={`whitespace-nowrap rounded-full px-2.5 py-1.5 sm:px-3 ${
            path.startsWith(l.href) ? "bg-white/10 text-zinc-50" : "text-zinc-400 hover:text-zinc-100"
          }`}
        >
          <span className="sm:hidden">{l.short}</span>
          <span className="hidden sm:inline">{l.label}</span>
        </Link>
      ))}
    </nav>
  );
}
