import { describe, expect, it } from "vitest";
import { classify, isReceiptToken, runSpot, type TxFlows } from "./engine";

const ME = "0x00000000000000000000000000000000000000aa";
const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 1);
const ETH = { key: "ethereum:native", symbol: "ETH" };
const USDC = { key: "ethereum:0xa0b8", symbol: "USDC" };
const PEPE = { key: "ethereum:0x6982", symbol: "PEPE" };
const tx = (hash: string, day: number, flows: [typeof ETH, number][]): TxFlows => ({ chain: "ethereum", hash, timestamp: T0 + day * DAY, flows: flows.map(([t, amount]) => ({ ...t, amount })) });
// ETH: 2000 on day 0, 3000 on day 30; USDC always 1; PEPE unpriced
const price = (key: string, ms: number) => (key === ETH.key ? (ms < T0 + 30 * DAY ? 2000 : 3000) : key === USDC.key ? 1 : null);

describe("spot engine", () => {
  it("buy ETH with USDC, sell it later: gain = proceeds − FIFO cost", () => {
    const r = runSpot(ME, [tx("b1", 0, [[USDC, -4000], [ETH, 2]]), tx("s1", 30, [[ETH, -1], [USDC, 3000]])], price);
    const sell = r.events.filter((e) => e.type === "SPOT_SELL" && e.asset === "ETH");
    expect(sell).toHaveLength(1);
    expect(sell[0].exitValueUsd).toBe(3000);
    expect(sell[0].entryValueUsd).toBe(2000);
    expect(sell[0].realizedPnlUsd).toBe(1000);
    expect(sell[0].openedAt).toBe(T0);
  });

  it("FIFO uses the oldest lot first", () => {
    const r = runSpot(ME, [
      tx("b1", 0, [[USDC, -2000], [ETH, 1]]), // lot 1: 1 ETH @2000
      tx("b2", 31, [[USDC, -3000], [ETH, 1]]), // lot 2: 1 ETH @3000
      tx("s1", 40, [[ETH, -1.5], [USDC, 4500]]), // sells 1 @2000 + 0.5 @3000 = cost 3500
    ], price);
    const sell = r.events.find((e) => e.type === "SPOT_SELL" && e.asset === "ETH")!;
    expect(sell.entryValueUsd).toBe(3500);
    expect(sell.realizedPnlUsd).toBe(1000);
  });

  it("selling tokens that arrived for free (airdrop / transfer in) is flagged, never given a made-up cost", () => {
    const r = runSpot(ME, [tx("in", 0, [[ETH, 1]]), tx("s1", 30, [[ETH, -1], [USDC, 3000]])], price);
    const sell = r.events.find((e) => e.type === "SPOT_SELL")!;
    expect(sell.realizedPnlUsd).toBe(0);
    expect(sell.verification).toBe("missing");
    expect(r.noBasis).toEqual({ count: 1, proceedsUsd: 3000 });
  });

  it("a token with no reliable market price is never valued from the other side (vault receipts, spam): skipped", () => {
    const r = runSpot(ME, [tx("b1", 0, [[ETH, -1], [PEPE, 1_000_000]])], price);
    expect(r.events).toEqual([]);
    expect(r.skipped.unpriced).toBe(1);
  });

  it("sides worth very different amounts are not a plain trade (deposit + reward claim): skipped", () => {
    // gives 1 ETH ($2000), receives 9 USDC ($9): a vault deposit with a reward, not a sale
    const r = runSpot(ME, [tx("v", 0, [[ETH, -1], [USDC, 9]])], price);
    expect(r.events).toEqual([]);
    expect(r.skipped.mismatch).toBe(1);
  });

  it("stablecoins with no known purchase are costed at $1 each", () => {
    const r = runSpot(ME, [tx("b1", 0, [[USDC, -2000], [ETH, 1]])], price);
    const sell = r.events.find((e) => e.type === "SPOT_SELL" && e.asset === "USDC")!;
    expect(sell.entryValueUsd).toBe(2000);
    expect(sell.realizedPnlUsd).toBe(0);
    expect(sell.verification).toBe("estimated");
    expect(r.noBasis.count).toBe(0);
  });

  it("both sides unpriced: skipped and counted", () => {
    const SHIB = { key: "ethereum:0xshib", symbol: "SHIB" };
    const r = runSpot(ME, [tx("x", 0, [[PEPE, -5], [SHIB, 9]])], price);
    expect(r.events).toEqual([]);
    expect(r.skipped.unpriced).toBe(1);
  });

  it("sending tokens out without receiving anything doesn't realize a gain", () => {
    const r = runSpot(ME, [tx("b1", 0, [[USDC, -2000], [ETH, 1]]), tx("o", 5, [[ETH, -1]])], price);
    expect(r.events.filter((e) => e.type === "SPOT_SELL" && e.asset === "ETH")).toEqual([]);
  });

  it("liquidity, lending and staking receipts are not swaps", () => {
    const LP = { key: "ethereum:0xlp", symbol: "UNI-V2" };
    const r = runSpot(ME, [tx("lp", 0, [[ETH, -1], [USDC, -2000], [LP, 0.5]])], price);
    expect(r.events).toEqual([]);
    expect(r.skipped.liquidity).toBe(1);
    for (const s of ["aEthUSDC", "stETH", "wstETH", "UNI-V3-POS", "cUSDC", "variableDebtUSDC", "Cake-LP", "BPT"]) expect(isReceiptToken(s)).toBe(true);
    for (const s of ["ETH", "USDC", "PEPE", "ARB", "STRK", "AAVE", "cbBTC"]) expect(isReceiptToken(s)).toBe(false);
  });

  it("flows of the same token in one transaction are netted (refunds)", () => {
    const c = classify(tx("r", 0, [[ETH, -1], [ETH, 0.1], [USDC, 1800]]));
    expect(c.kind).toBe("swap");
    expect(c.outs[0].amount).toBeCloseTo(-0.9, 10);
  });

  it("buys are recorded for traceability and never realize anything", () => {
    const r = runSpot(ME, [tx("b1", 0, [[USDC, -2000], [ETH, 1]])], price);
    const buy = r.events.find((e) => e.type === "SPOT_BUY")!;
    expect(buy).toMatchObject({ asset: "ETH", realizedPnlUsd: 0, quantity: 1, price: 2000 });
    // The USDC given up is a disposal costed at $1 each (stablecoin with no known purchase)
    expect(r.events.find((e) => e.type === "SPOT_SELL")!.asset).toBe("USDC");
  });
});
