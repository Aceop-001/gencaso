import { describe, expect, it } from "vitest";
import type { FinancialEvent, FxTable } from "../engine/schema";
import { spotSales, spotSummary } from "./spot";
import type { TaxInput } from "./types";

const DAY = 86_400_000;
const T0 = Date.UTC(2025, 0, 10);
const ev = (type: FinancialEvent["type"], day: number, qty: number, usd: number, asset = "ETH", key = "ethereum:native"): FinancialEvent => ({
  id: `${type}-${day}-${qty}`, protocol: "spot-dex", chain: "ethereum", account: "me", timestamp: T0 + day * DAY, category: "spot", type,
  asset, market: { id: key, name: asset }, quantity: qty, realizedPnlUsd: 0, feeUsd: 0, fundingUsd: 0,
  entryValueUsd: type === "SPOT_BUY" ? usd : undefined, exitValueUsd: type === "SPOT_SELL" ? usd : undefined,
  fiat: { currency: "USD", source: "t" }, source: "t", verification: "estimated", confidence: 1,
});
// EUR per USD: 0.90 for the first 100 days, then 0.80
const fx = (): FxTable => {
  const rates: Record<string, number> = {};
  for (let d = -20; d < 800; d++) rates[new Date(T0 + d * DAY).toISOString().slice(0, 10)] = d < 100 ? 0.9 : 0.8;
  return { source: "t", rates: { EUR: rates }, missing: [] };
};
const input = (events: FinancialEvent[], year = 2025): TaxInput => ({
  events, fx: fx(), profile: { traderType: "individual", otherIncomeLocal: 0 },
  taxYear: { id: String(year), label: String(year), start: Date.UTC(year, 0, 1), end: Date.UTC(year + 1, 0, 1) },
});

describe("spot replay in local currency", () => {
  it("converts the purchase at the purchase date and the sale at the sale date", () => {
    // buy 1 ETH for $2000 (EUR 0.90 → €1800); sell on day 150 for $2000 (EUR 0.80 → €1600): a €200 loss in EUR
    const { sales } = spotSales(input([ev("SPOT_BUY", 0, 1, 2000), ev("SPOT_SELL", 150, 1, 2000)]), "EUR", "fifo");
    expect(sales).toHaveLength(1);
    expect(sales[0].cost).toBeCloseTo(1800, 6);
    expect(sales[0].proceeds).toBeCloseTo(1600, 6);
    expect(sales[0].gain).toBeCloseTo(-200, 6);
  });

  it("FIFO splits a sale across purchases, each slice with its own holding period", () => {
    const { sales } = spotSales(input([ev("SPOT_BUY", 0, 1, 1000), ev("SPOT_BUY", 50, 1, 3000), ev("SPOT_SELL", 400, 1.5, 6000)], 2026), "USD", "fifo");
    const s = sales[0];
    expect(s.slices.map((x) => x.qty)).toEqual([1, 0.5]);
    expect(s.cost).toBeCloseTo(1000 + 1500, 6);
    expect(s.slices[0].heldMs).toBe(400 * DAY);
    const sum = spotSummary(sales, 365 * DAY);
    expect(sum.long).toBeCloseTo(4000 - 1000, 6); // 1 ETH held 400 days
    expect(sum.short).toBeCloseTo(2000 - 1500, 6); // 0.5 ETH held 350 days
  });

  it("average cost pools purchases", () => {
    const { sales } = spotSales(input([ev("SPOT_BUY", 0, 1, 1000), ev("SPOT_BUY", 10, 1, 3000), ev("SPOT_SELL", 20, 1, 2500)]), "USD", "average");
    expect(sales[0].cost).toBeCloseTo(2000, 6);
    expect(sales[0].gain).toBeCloseTo(500, 6);
  });

  it("coins that arrived for free leave their share's gain out; stablecoins are taken at $1", () => {
    const free = spotSales(input([ev("DEPOSIT", 0, 1, 0), ev("SPOT_SELL", 10, 1, 2000)]), "USD", "fifo").sales[0];
    expect(free.unknownShare).toBe(1);
    expect(free.gain).toBe(0);
    const usdc = spotSales(input([ev("DEPOSIT", 0, 500, 0, "USDC", "ethereum:0xa0b8"), ev("SPOT_SELL", 10, 500, 499, "USDC", "ethereum:0xa0b8")]), "USD", "fifo").sales[0];
    expect(usdc.unknownShare).toBe(0);
    expect(usdc.gain).toBeCloseTo(-1, 6);
  });

  it("coins sent out without a sale leave the lots, so later sales use the right purchases", () => {
    const { sales } = spotSales(input([ev("SPOT_BUY", 0, 1, 1000), ev("WITHDRAWAL", 5, 1, 0), ev("SPOT_BUY", 10, 1, 3000), ev("SPOT_SELL", 20, 1, 3500)]), "USD", "fifo");
    expect(sales[0].cost).toBeCloseTo(3000, 6);
  });

  it("only sales inside the tax year are returned, but earlier purchases still set their cost", () => {
    const { sales } = spotSales(input([ev("SPOT_BUY", -5, 1, 1000), ev("SPOT_SELL", 400, 1, 4000)], 2026), "USD", "fifo");
    expect(sales).toHaveLength(1);
    expect(sales[0].gain).toBeCloseTo(3000, 6);
    expect(spotSales(input([ev("SPOT_BUY", -5, 1, 1000), ev("SPOT_SELL", 400, 1, 4000)], 2025), "USD", "fifo").sales).toEqual([]);
  });

  it("no-loss-offset regimes can use each sale's gain on its own", () => {
    const { sales } = spotSales(input([ev("SPOT_BUY", 0, 2, 2000), ev("SPOT_SELL", 5, 1, 1500), ev("SPOT_SELL", 6, 1, 500)]), "USD", "fifo");
    const sum = spotSummary(sales, 365 * DAY);
    expect(sum.net).toBeCloseTo(0, 6);
    expect(sum.gainsOnly).toBeCloseTo(500, 6);
  });
});
