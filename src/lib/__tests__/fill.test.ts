import { describe, expect, it } from "vitest";
import { measureFill, WSOL } from "../fill";
import type { ParsedTx } from "../sandwich";
import sandwichJson from "./fixtures/sandwich-481067856.json";

// The victim fill from the real mainnet sandwich: a wallet bought 7Hn8… with SOL.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const s = sandwichJson as any;
const victim = s.parsed[s.victim] as ParsedTx;
const owner = victim.transaction.message.accountKeys[0].pubkey;
const token = victim.meta!.postTokenBalances.find((b) => b.owner === owner && b.mint !== WSOL)!.mint;

describe("measureFill", () => {
  it("reads what the wallet sent and received, fee added back", () => {
    const f = measureFill(victim, owner, WSOL, token)!;
    expect(f.amountOut).toBeCloseTo(276679.6605, 3);
    expect(f.amountIn).toBeCloseTo(0.59317, 4);
  });

  it("uses the exact quoted input when given (ignores rent for new token accounts)", () => {
    expect(measureFill(victim, owner, WSOL, token, 0.5)!.amountIn).toBe(0.5);
  });

  it("rejects failed transactions and wrong wallets", () => {
    expect(measureFill({ ...victim, meta: { ...victim.meta!, err: { InstructionError: [2, { Custom: 6001 }] } } }, owner, WSOL, token)).toBeNull();
    expect(measureFill(victim, "11111111111111111111111111111111", WSOL, token)).toBeNull();
  });
});
