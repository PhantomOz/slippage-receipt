import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyReceipt } from "@/components/verify-receipt";

export async function generateMetadata({ params }: PageProps<"/r/[sig]">): Promise<Metadata> {
  const { sig } = await params;
  const image = `/api/og/${sig}`;
  return {
    title: "Stamped receipt · Slipwise",
    description: "A Solana wallet's hidden swap costs, stamped on-chain and re-verifiable against CoinGecko data.",
    openGraph: { images: [image] },
    twitter: { card: "summary_large_image", images: [image] },
  };
}

export default function Page({ params }: PageProps<"/r/[sig]">) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-5xl px-4 py-14 text-zinc-400">Loading…</main>}>
      <VerifyReceipt params={params} />
    </Suspense>
  );
}
