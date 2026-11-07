import { describe, expect, it } from "vitest";
import { summarize } from "../engine/summary";
import { normalizeJupiter, type JupTrade } from "./jupiter";

/** Field values copied from real trades returned by perps-api.jup.ag (2026-11). */
const W = "5bhAba9uP6s5fDDUCS5TBGBY8histDuWpp9QPQpsrtaJ";
const t = (o: Partial<JupTrade>): JupTrade => ({
  positionName: "SOL-PERP", positionPubkey: "pos1", side: "long", action: "Increase", orderType: "Market",
  price: "90.33", size: "512128.06", pnl: null, fee: "409.76", borrowFee: "0.06", createdTime: 1_794_000_000, txHash: "tx1", ...o,
});

describe("Jupiter Perps → Gencaso events", () => {
  it("decrease carries the realized P&L before fees; borrow fee becomes funding; the rest is the trading fee", () => {
    const [inc, dec] = normalizeJupiter(W, [
      t({ action: "Increase", txHash: "a", createdTime: 1_794_000_000, fee: "307.28", borrowFee: "0" }),
      t({ action: "Decrease", txHash: "b", createdTime: 1_794_003_600, pnl: "3126.97", fee: "409.76", borrowFee: "0.06" }),
    ]);
    expect(inc.type).toBe("PERP_INCREASE");
    expect(inc.feeUsd).toBe(307.28);
    expect(dec).toMatchObject({ type: "PERP_CLOSE", realizedPnlUsd: 3126.97, feeUsd: 409.7, fundingUsd: -0.06, asset: "SOL", openedAt: 1_794_000_000_000 });
    expect(dec.market?.name).toBe("SOL-PERP · long");
    const s = summarize([inc, dec]);
    expect(s.netTradingResult).toBeCloseTo(3126.97 - 307.28 - 409.76, 6);
  });

  it("liquidations are labelled; a null P&L counts as zero", () => {
    const [liq] = normalizeJupiter(W, [t({ action: "Decrease", orderType: "Liquidation", pnl: "-5031.20", txHash: "l" })]);
    expect(liq).toMatchObject({ type: "LIQUIDATION", realizedPnlUsd: -5031.2 });
    expect(normalizeJupiter(W, [t({ action: "Decrease", pnl: null, txHash: "z" })])[0].realizedPnlUsd).toBe(0);
  });

  it("the sum of P&L before fees is Jupiter's own weekly totalPnlUsd (how it was verified)", () => {
    const ev = normalizeJupiter(W, [t({ action: "Decrease", pnl: "40000.00", txHash: "1" }), t({ action: "Decrease", pnl: "3599.10", txHash: "2" })]);
    expect(ev.reduce((a, e) => a + e.realizedPnlUsd, 0)).toBeCloseTo(43599.1, 6);
  });

  it("ids are stable and unique per transaction, position and action", () => {
    const ev = normalizeJupiter(W, [t({ txHash: "x" }), t({ txHash: "x", action: "Decrease", pnl: "1" })]);
    expect(new Set(ev.map((e) => e.id)).size).toBe(2);
  });
});
