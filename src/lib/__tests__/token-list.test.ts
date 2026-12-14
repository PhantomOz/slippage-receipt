import { describe, expect, it } from "vitest";
import { mintForSymbol, POPULAR_TOKENS } from "../token-list";

describe("POPULAR_TOKENS", () => {
  it("lists nine tokens with unique, well-formed mints, majors first", () => {
    expect(POPULAR_TOKENS).toHaveLength(9);
    expect(new Set(POPULAR_TOKENS.map((t) => t.mint)).size).toBe(9);
    for (const t of POPULAR_TOKENS) expect(t.mint).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
    expect(POPULAR_TOKENS.slice(0, 3).map((t) => t.symbol)).toEqual(["SOL", "USDC", "USDT"]);
  });

  it("maps symbols to mints, case-insensitively", () => {
    expect(mintForSymbol("jup")).toBe("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN");
    expect(mintForSymbol("SOL")).toBe("So11111111111111111111111111111111111111112");
    expect(mintForSymbol("PUNCH")).toBeUndefined();
  });
});
