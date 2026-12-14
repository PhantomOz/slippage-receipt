import type { Metadata } from "next";
import { TradeCheck } from "@/components/trade-check";

export const metadata: Metadata = {
  title: "Predict & swap · Slipwise",
  description: "Expected all-in cost, size curve and a safe slippage setting for a Solana swap, before you make it.",
};

export default function CheckPage() {
  return <TradeCheck />;
}
