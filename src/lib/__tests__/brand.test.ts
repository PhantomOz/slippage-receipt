import { describe, expect, it } from "vitest";
import { PARTNERS, PRODUCT, TAGLINE } from "../brand";

describe("brand", () => {
  it("names the product and tagline", () => {
    expect(PRODUCT).toBe("Slipwise");
    expect(TAGLINE).toBe("Know what your Solana swaps really cost — before and after.");
  });

  it("lists the four partners in order with the required wording", () => {
    expect(PARTNERS.map((p) => p.name)).toEqual(["Solana", "Jupiter", "CoinGecko", "GeckoTerminal"]);
    expect(PARTNERS.map((p) => p.label)).toEqual([
      "Built on Solana",
      "Routes by Jupiter",
      "Price data by CoinGecko API",
      "On-chain data by GeckoTerminal",
    ]);
  });

  it("links CoinGecko and GeckoTerminal where their guide asks", () => {
    expect(PARTNERS.find((p) => p.name === "CoinGecko")!.href).toBe("https://www.coingecko.com/en/api");
    expect(PARTNERS.find((p) => p.name === "GeckoTerminal")!.href).toBe("https://www.geckoterminal.com");
    for (const p of PARTNERS) expect(p.href.startsWith("https://")).toBe(true);
  });

  it("uses official logo files", () => {
    const logo = (n: string) => PARTNERS.find((p) => p.name === n)!.logo;
    expect(logo("CoinGecko")).toBe("/brand/coingecko-api.svg");
    expect(logo("GeckoTerminal")).toBe("/brand/geckoterminal.svg");
    expect(logo("Solana")).toBe("https://coin-images.coingecko.com/coins/images/21629/large/solana.jpg?1696520989");
    expect(logo("Jupiter")).toBe("https://coin-images.coingecko.com/coins/images/34188/large/jup.png?1704266489");
  });

  it("never claims a partnership or endorsement", () => {
    for (const p of PARTNERS) expect(p.label).not.toMatch(/partner|endors/i);
  });
});
