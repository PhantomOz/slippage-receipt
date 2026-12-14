// Product name, tagline and the services credited on every page.

export const PRODUCT = "Slipwise";
export const TAGLINE = "Know what your Solana swaps really cost — before and after.";

export interface Partner {
  name: "Solana" | "Jupiter" | "CoinGecko" | "GeckoTerminal";
  label: string;
  href: string;
  /** Official mark: CoinGecko/GeckoTerminal from CoinGecko's brand kit (unmodified); Solana and Jupiter as CoinGecko serves them for SOL and JUP. */
  logo: string;
  /** Lockups already contain the name; marks need the name next to them. */
  kind: "mark" | "lockup";
}

export const PARTNERS: Partner[] = [
  {
    name: "Solana",
    label: "Built on Solana",
    href: "https://solana.com",
    logo: "https://coin-images.coingecko.com/coins/images/21629/large/solana.jpg?1696520989",
    kind: "mark",
  },
  {
    name: "Jupiter",
    label: "Routes by Jupiter",
    href: "https://jup.ag",
    logo: "https://coin-images.coingecko.com/coins/images/34188/large/jup.png?1704266489",
    kind: "mark",
  },
  { name: "CoinGecko", label: "Price data by CoinGecko API", href: "https://www.coingecko.com/en/api", logo: "/brand/coingecko-api.svg", kind: "lockup" },
  { name: "GeckoTerminal", label: "On-chain data by GeckoTerminal", href: "https://www.geckoterminal.com", logo: "/brand/geckoterminal.svg", kind: "lockup" },
];
