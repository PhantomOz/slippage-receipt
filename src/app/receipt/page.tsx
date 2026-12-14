import type { Metadata } from "next";
import { ReceiptApp } from "@/components/receipt-app";

export const metadata: Metadata = {
  title: "Receipt · Slipwise",
  description: "What your past Solana swaps really cost: every fill priced against CoinGecko market data one second before it landed.",
};

export default function ReceiptPage() {
  return <ReceiptApp />;
}
