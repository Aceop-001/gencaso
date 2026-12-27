import { describe, expect, it } from "vitest";
import { compareCountries, comparisonEvents } from "./compare";
import { summarize } from "./engine/summary";
import { FX_CURRENCIES } from "./fx/fx";
import { JURISDICTIONS, taxYearsWithActivity } from "./tax";

const events = comparisonEvents();

describe("homepage country comparison", () => {
  it("gives every country exactly the same trades: one supported tax year each", () => {
    for (const j of JURISDICTIONS) {
      const years = taxYearsWithActivity(j, { events } as never);
      expect(years.map((y) => y.id), j.code).toHaveLength(1);
      expect(j.supportedYears, j.code).toContain(years[0].id);
    }
  });

  it("produces a tax figure for every country", () => {
    const days: Record<string, number> = {};
    for (let t = Date.UTC(2025, 0, 1); t < Date.UTC(2026, 11, 31); t += 86_400_000) days[new Date(t).toISOString().slice(0, 10)] = 10;
    const fx = { source: "test", rates: Object.fromEntries(FX_CURRENCIES.map((c) => [c, days])), missing: [] } as never;
    const taxes = compareCountries(events, fx, Date.UTC(2026, 11, 27));
    if (process.env.SHOW) console.log(summarize(events).netTradingResult, Object.fromEntries(taxes));
    expect(taxes.size).toBe(JURISDICTIONS.length);
    expect(taxes.get("AE")).toBe(0);
    expect(taxes.get("IN")!).toBeGreaterThan(0);
  });
});
