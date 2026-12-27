import { describe, expect, it } from "vitest";
import { parseAmount, parseRows, readWallets, startedYears, toCsv, verdict } from "./check";
import { comparisonEvents } from "./compare";
import type { FinancialEvent, WalletDataset } from "./engine/schema";
import { calendarFile, daysUntil, filingFor } from "./filing";
import { levers, taxWithExtra } from "./guide";
import { calculateTax, jurisdiction, JURISDICTIONS, taxYearsWithActivity, type CountryCode, type TaxProfile } from "./tax";

const person: TaxProfile = { traderType: "individual", otherIncomeLocal: 0 };
const NOW = Date.UTC(2026, 11, 27);
/** One local unit per dollar, every day of 2025 and 2026 */
const days = Object.fromEntries(Array.from({ length: 730 }, (_, i) => [new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10), 1]));
const rates = Object.fromEntries(JURISDICTIONS.map((j) => [j.currency, days]));
const dataset = (events: FinancialEvent[], extra: Partial<WalletDataset> = {}): WalletDataset => ({ address: "demo", isDemo: true, fetchedAt: NOW, events, providers: [], dataWarnings: [], openPositions: [], fx: { source: "", rates, missing: [] }, ...extra });
const trade = (id: string, pnl: number, o: Partial<FinancialEvent> = {}): FinancialEvent => ({
  id, protocol: "mock", chain: "x", account: "demo", timestamp: Date.UTC(2025, 7, 1), category: "perp", type: "PERP_CLOSE", asset: "BTC", quantity: 1,
  entryValueUsd: 1000, exitValueUsd: 1000 + pnl, realizedPnlUsd: pnl, feeUsd: 0, fundingUsd: 0, fiat: { currency: "USD", source: "" }, source: "", verification: "mock", confidence: 1, ...o,
});
const yearOf = (c: CountryCode, ds: WalletDataset) => taxYearsWithActivity(jurisdiction(c), ds)[0];
const lever = (c: CountryCode, ds: WalletDataset, id: string, p = person) => levers(ds, c, c, yearOf(c, ds), p).find((l) => l.id === id);

describe("tax guide", () => {
  it("knows losses don't count in India for an individual: 30% plus 4% cess on gains alone", () => {
    const ds = dataset([trade("a", 1000), trade("b", -1000)]);
    expect(calculateTax(ds, "IN", yearOf("IN", ds), person).taxUsd).toBeCloseTo(312, 2);
    expect(lever("IN", ds, "losses")?.effect).toBeCloseTo(0, 6);
    expect(lever("IN", ds, "losses")?.body).toContain("don't lower");
  });

  it("shows what losses and fees save where they do count", () => {
    const ds = dataset([trade("a", 100_000), trade("b", -40_000, { feeUsd: 5_000 })]);
    const gb = yearOf("GB", ds);
    const without = calculateTax(dataset([trade("a", 100_000)]), "GB", gb, person).taxUsd!;
    expect(lever("GB", ds, "losses")!.effect).toBeLessThan(-1);
    expect(lever("GB", ds, "costs")!.effect).toBeLessThan(-1);
    expect(without).toBeGreaterThan(calculateTax(ds, "GB", gb, person).taxUsd!);
  });

  it("prices one more trade with the same engine", () => {
    const ds = dataset([trade("a", 1000)]);
    const y = yearOf("IN", ds);
    expect(taxWithExtra(ds, "IN", y, person, 0)).toBeCloseTo(312, 2);
    expect(taxWithExtra(ds, "IN", y, person, 1000)).toBeCloseTo(624, 2);
    expect(taxWithExtra(ds, "IN", y, person, -1000)).toBeCloseTo(312, 2);
  });

  it("finds Germany's one-year rule for NFTs", () => {
    const sold = Date.UTC(2025, 7, 1);
    const ds = dataset([trade("n", 90_000, { category: "nft", type: "NFT_SELL", openedAt: sold - 30 * 86_400_000 })]);
    const y = yearOf("DE", ds);
    expect(lever("DE", ds, "hold")!.effect).toBeCloseTo(-calculateTax(ds, "DE", y, person).taxUsd!, 2);
  });

  it("counts open positions only while the year is running", () => {
    const openPositions = [{ protocol: "hyperliquid" as const, asset: "ETH", quantity: 1, avgEntryPrice: 1000, unrealizedPnlUsd: 500 }];
    const events = [trade("a", 1000)];
    expect(lever("IN", dataset(events, { openPositions }), "open")).toBeUndefined();
    expect(lever("IN", dataset(events, { openPositions, fetchedAt: Date.UTC(2025, 9, 1) }), "open")!.effect).toBeCloseTo(156, 2);
  });

  it("works in every country without touching the real trades", () => {
    const ds = dataset(comparisonEvents());
    const before = JSON.stringify(ds);
    for (const j of JURISDICTIONS) {
      const rows = levers(ds, j.code, j.name, yearOf(j.code, ds), person);
      expect(rows.length, j.code).toBeGreaterThanOrEqual(3);
      for (const r of rows) expect(Number.isFinite(r.effect), `${j.code} ${r.id}`).toBe(true);
    }
    expect(JSON.stringify(ds)).toBe(before);
  });
});

describe("filing dates", () => {
  const due = (c: CountryCode, ms: number, t: TaxProfile["traderType"] = "individual") => filingFor(c, jurisdiction(c).taxYearOf(ms), t).dues.map((d) => d.date);
  it("follows each tax year", () => {
    const mid = Date.UTC(2025, 7, 1);
    expect(due("US", mid)).toEqual(["2026-04-15", "2026-10-15"]);
    expect(due("GB", mid)).toEqual(["2026-10-05", "2027-01-31"]);
    expect(due("IN", mid)).toEqual(["2026-07-31"]);
    expect(due("IN", mid, "business")).toEqual(["2026-08-31"]);
    expect(due("AU", mid)).toEqual(["2026-10-31"]);
    expect(due("JP", mid)).toEqual(["2026-03-15"]);
    expect(due("PK", mid)).toEqual(["2026-09-30"]);
    expect(due("ZA", mid)).toEqual(["2026-10-23"]);
    expect(due("FR", Date.UTC(2026, 5, 1))).toEqual([null]);
  });
  it("gives every country real dates after the year ends, or a plain reason", () => {
    for (const j of JURISDICTIONS) for (const y of startedYears(j, NOW)) for (const d of filingFor(j.code, y, "individual").dues) {
      expect(d.what.length).toBeGreaterThan(2);
      if (d.date) {
        expect(new Date(d.date).toISOString().slice(0, 10)).toBe(d.date);
        expect(Date.parse(d.date), `${j.code} ${y.id}`).toBeGreaterThanOrEqual(y.end);
      }
    }
  });
  it("writes a calendar with only the dates still ahead", () => {
    const f = filingFor("GB", jurisdiction("GB").taxYearOf(Date.UTC(2025, 7, 1)), "individual");
    const ics = calendarFile("United Kingdom", "2025-26", f, NOW)!;
    expect(ics).toContain("DTSTART;VALUE=DATE:20270131");
    expect(ics).toContain("DTEND;VALUE=DATE:20270201");
    expect(ics).not.toContain("20261005");
    for (const l of ics.split("\r\n")) expect(l.length).toBeLessThanOrEqual(75);
    expect(calendarFile("United Kingdom", "2025-26", f, Date.UTC(2027, 5, 1))).toBeNull();
    expect(daysUntil("2027-01-31", NOW + 5 * 3_600_000)).toBe(35);
  });
});

describe("checking returns", () => {
  const A = `0x${"a".repeat(40)}`;
  const B = `0x${"b".repeat(40)}`;
  it("compares with a 5% margin and never judges incomplete data", () => {
    expect(verdict(96, 100, true)).toBe("match");
    expect(verdict(0, 0, true)).toBe("match");
    expect(verdict(50, 100, true)).toBe("chain-higher");
    expect(verdict(200, 100, true)).toBe("declared-higher");
    expect(verdict(50, 100, false)).toBe("incomplete");
  });
  it("reads amounts the way people write them", () => {
    expect(["1,250.50", "1.250,50", "1 250,50", "12,50,000", "1250", "0", "1,250"].map(parseAmount)).toEqual([1250.5, 1250.5, 1250.5, 1_250_000, 1250, 0, 1250]);
    expect(["", "abc", "-5", "$5"].map(parseAmount)).toEqual([null, null, null, null]);
  });
  it("reads two pasted columns and skips the heading", () => {
    expect(parseRows(`Wallet\tDeclared\n${A}\t1,250.50\n${A} ${B};300\r\n${B}\n`)).toEqual([
      { wallets: A, declared: "1,250.50" }, { wallets: `${A} ${B}`, declared: "300" }, { wallets: B, declared: "" },
    ]);
  });
  it("refuses keys and too many wallets", () => {
    expect(readWallets(`0x${"1".repeat(64)}`)).toHaveProperty("error", expect.stringContaining("private key"));
    expect(readWallets(Array.from({ length: 6 }, (_, i) => `0x${String(i).repeat(40)}`).join(" "))).toHaveProperty("error");
    expect(readWallets(`${A} ${B}`)).toEqual({ wallets: [A, B] });
  });
  it("lists started years newest first and keeps spreadsheet cells plain", () => {
    expect(startedYears(jurisdiction("IN"), NOW).map((y) => y.id)).toEqual(["FY2026-27", "FY2025-26", "FY2024-25"]);
    expect(toCsv([["=1+1", 'a"b', -5]])).toBe(`'=1+1,"a""b",-5`);
  });
});
