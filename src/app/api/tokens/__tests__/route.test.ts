import { afterEach, describe, expect, it, vi } from "vitest";

const tokenMeta = vi.fn();
vi.mock("@/lib/coingecko", () => ({ tokenMeta: (a: string[]) => tokenMeta(a) }));

const { GET } = await import("../route");

afterEach(() => tokenMeta.mockReset());

describe("GET /api/tokens", () => {
  it("does not cache a degraded list and names tokens by symbol", async () => {
    // tokenMeta's fallback when CoinGecko fails: name = mint, no image
    tokenMeta.mockImplementation(async (addrs: string[]) => new Map(addrs.map((a) => [a, { address: a, symbol: a.slice(0, 4), name: a }])));
    const res = await GET();
    expect(res.headers.get("cache-control")).toBe("no-store");
    const { tokens } = await res.json();
    expect(tokens[3]).toMatchObject({ symbol: "JUP", name: "JUP" });
  });

  it("caches a complete list for an hour", async () => {
    tokenMeta.mockImplementation(
      async (addrs: string[]) => new Map(addrs.map((a) => [a, { address: a, symbol: "X", name: "Token", imageUrl: "https://example.invalid/x.png" }])),
    );
    const res = await GET();
    expect(res.headers.get("cache-control")).toBe("public, max-age=3600");
  });
});
