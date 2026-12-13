import { describe, expect, it } from "vitest";
import block from "./fixtures/block-481057288-pool.json";
import sandwichJson from "./fixtures/sandwich-481067856.json";
import { adviseReceipt } from "../advice";
import { findBrackets, isSandwich, ownerDeltas, WSOL, type BlockAccountsTx, type MevCheck, type ParsedTx } from "../sandwich";
import type { MeasuredSwap } from "../types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sandwichBlock = sandwichJson as any;
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const PUNCH = "PunchMint1111111111111111111111111111111111";
const POOL = "Pool111111111111111111111111111111111111111";

function tx(sig: string, signer: string, pool = POOL, err: unknown = null): BlockAccountsTx {
  return {
    transaction: {
      signatures: [sig],
      accountKeys: [
        { pubkey: signer, signer: true, writable: true },
        { pubkey: pool, signer: false, writable: true },
      ],
    },
    meta: { err },
  };
}

describe("findBrackets", () => {
  it("finds a wallet trading the pool right before and after the victim", () => {
    const txs = [tx("a", "bot"), tx("v", "me"), tx("other", "x", "OtherPool"), tx("b", "bot")];
    expect(findBrackets(txs, "v", [POOL])).toEqual([{ attacker: "bot", frontTx: "a", backTx: "b" }]);
  });

  it("ignores failed transactions and the victim's own trades", () => {
    const txs = [tx("a", "bot", POOL, { err: 1 }), tx("m", "me"), tx("v", "me"), tx("b", "bot"), tx("m2", "me")];
    expect(findBrackets(txs, "v", [POOL])).toEqual([]);
  });

  it("finds no bracket around the real Punch fill (block 481057288)", () => {
    // 9.886 SOL -> Punch on pumpswap: costly (551 bps) but the trades around it came from other wallets.
    const res = findBrackets(block.transactions as BlockAccountsTx[], block.victim, [block.pool]);
    expect(block.transactions.some((t) => t.transaction.signatures[0] === block.victim)).toBe(true);
    expect(res).toEqual([]);
  });
});

function parsed(owner: string, deltas: { mint: string; pre: number; post: number }[], lamports: [number, number], fee = 5000): ParsedTx {
  return {
    meta: {
      err: null,
      fee,
      preBalances: [lamports[0]],
      postBalances: [lamports[1]],
      preTokenBalances: deltas.map((d, i) => ({ accountIndex: i + 1, mint: d.mint, owner, uiTokenAmount: { uiAmountString: String(d.pre) } })),
      postTokenBalances: deltas.map((d, i) => ({ accountIndex: i + 1, mint: d.mint, owner, uiTokenAmount: { uiAmountString: String(d.post) } })),
    },
    transaction: { message: { accountKeys: [{ pubkey: owner }] } },
  };
}

describe("ownerDeltas + isSandwich", () => {
  it("adds the fee back and folds native SOL into WSOL", () => {
    const d = ownerDeltas(parsed("bot", [{ mint: PUNCH, pre: 0, post: 1000 }], [10e9, 8e9 - 5000]), "bot");
    expect(d[PUNCH]).toBe(1000);
    expect(d[WSOL]).toBeCloseTo(-2, 9);
  });

  it("confirms a sandwich: bot buys what the victim bought, then sells it back", () => {
    const front = ownerDeltas(parsed("bot", [{ mint: PUNCH, pre: 0, post: 1000 }], [10e9, 8e9]), "bot");
    const back = ownerDeltas(parsed("bot", [{ mint: PUNCH, pre: 1000, post: 0 }], [8e9, 10.1e9]), "bot");
    expect(isSandwich(front, back, PUNCH)).toEqual({ sandwiched: true, frontBought: 1000, backSold: 1000 });
  });

  it("rejects market-maker quote updates and opposite-direction trades", () => {
    expect(isSandwich({}, {}, PUNCH).sandwiched).toBe(false);
    // bot sold Punch before and bought after: not front-running a Punch buy
    expect(isSandwich({ [PUNCH]: -1000 }, { [PUNCH]: 1000 }, PUNCH).sandwiched).toBe(false);
    // bought but barely sold back
    expect(isSandwich({ [PUNCH]: 1000 }, { [PUNCH]: -10 }, PUNCH).sandwiched).toBe(false);
  });

  it("detects a real mainnet sandwich (slot 481067856)", () => {
    // E8gWE67W bought 414,988 7Hn8 for 0.883 SOL, the victim bought 276,680 for 0.593 SOL,
    // then E8gWE67W sold 386,078 for 0.807 SOL. One unrelated trade sits between victim and back-run.
    const s = sandwichBlock;
    const brackets = findBrackets(s.transactions as BlockAccountsTx[], s.victim, [s.pool]);
    expect(brackets).toHaveLength(1);
    expect(brackets[0]).toMatchObject({ frontTx: s.front, backTx: s.back });
    expect(brackets[0].attacker.startsWith("E8gWE67W")).toBe(true);
    const tokenOut = "7Hn8oz";
    const victimOut = Object.keys(ownerDeltas(s.parsed[s.victim] as ParsedTx, (s.parsed[s.victim] as ParsedTx).transaction.message.accountKeys[0].pubkey)).find((m) => m.startsWith(tokenOut))!;
    const r = isSandwich(
      ownerDeltas(s.parsed[s.front] as ParsedTx, brackets[0].attacker),
      ownerDeltas(s.parsed[s.back] as ParsedTx, brackets[0].attacker),
      victimOut,
    );
    expect(r.sandwiched).toBe(true);
    expect(r.frontBought).toBeCloseTo(414987.5633, 3);
    expect(r.backSold).toBeCloseTo(386077.6907, 3);
  });
});

function fill(p: Partial<MeasuredSwap>): MeasuredSwap {
  return {
    txHash: p.txHash ?? Math.random().toString(36),
    timestamp: 0,
    blockNumber: 1,
    legs: [],
    shape: "single",
    pools: [],
    dexes: ["orca"],
    tokenIn: WSOL,
    tokenOut: USDC,
    amountIn: 1,
    amountOut: 1,
    status: "measured",
    confidence: "high",
    valueInUsd: 1000,
    costUsd: 0.6,
    costBps: 6,
    ...p,
  } as MeasuredSwap;
}
const sym = (m?: string) => (m === WSOL ? "SOL" : m === USDC ? "USDC" : m === PUNCH ? "PUNCH" : "?");

describe("adviseReceipt", () => {
  it("calls out a dominant price-impact trade and says it wasn't a sandwich", () => {
    const big = fill({ txHash: "big", tokenOut: PUNCH, dexes: ["pumpswap"], valueInUsd: 569, costUsd: 31.37, costBps: 551 });
    const mev: Record<string, MevCheck> = { big: { txHash: "big", verdict: "clean" } };
    const tips = adviseReceipt([big, fill({}), fill({})], mev, sym);
    expect(tips[0].text).toMatch(/SOL→PUNCH on pumpswap at 551 bps/);
    expect(tips[0].text).toMatch(/wasn't a sandwich/);
  });

  it("puts sandwiches first", () => {
    const hit = fill({ txHash: "s", tokenOut: PUNCH, costUsd: 5, costBps: 120 });
    const tips = adviseReceipt([hit, fill({ costUsd: 8, costBps: 400, tokenOut: PUNCH, dexes: ["x"] })], { s: { txHash: "s", verdict: "sandwiched" } }, sym);
    expect(tips[0].text).toMatch(/sandwiched by a bot/);
  });

  it("compares venues only within the same pair", () => {
    const tips = adviseReceipt(
      [
        fill({ dexes: ["orca"], valueInUsd: 500, costUsd: 0.25, costBps: 5 }),
        fill({ dexes: ["orca"], valueInUsd: 500, costUsd: 0.25, costBps: 5 }),
        fill({ dexes: ["raydium"], valueInUsd: 1000, costUsd: 2, costBps: 20 }),
        fill({ dexes: ["raydium"], valueInUsd: 1000, costUsd: 2, costBps: 20 }),
        fill({ dexes: ["meteora"], valueInUsd: 1000, costUsd: -5, costBps: -50 }), // one lucky fill: not a venue rate
        fill({ dexes: ["pumpswap"], tokenOut: PUNCH, valueInUsd: 100, costUsd: 0.1, costBps: 10 }),
      ],
      {},
      sym,
    );
    const venue = tips.find((t) => t.text.includes("↔"))!;
    expect(venue.text).toMatch(/On SOL↔USDC, your raydium fills cost 20\.0 bps vs 5\.0 bps on orca/);
    expect(venue.text).toMatch(/~\$3\.00 less/);
    expect(tips.some((t) => t.text.includes("pumpswap") || t.text.includes("meteora"))).toBe(false);
  });

  it("says when execution is already good", () => {
    const tips = adviseReceipt([fill({}), fill({})], {}, sym);
    expect(tips).toHaveLength(1);
    expect(tips[0].text).toMatch(/Nothing to fix/);
  });
});
