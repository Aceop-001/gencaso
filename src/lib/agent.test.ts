import { describe, expect, it } from "vitest";
import { answer, understand, type Context, type Intent } from "./agent";
import { comparisonEvents } from "./compare";
import type { WalletDataset } from "./engine/schema";
import { calculateTax, jurisdiction, JURISDICTIONS, taxYearsWithActivity } from "./tax";

const NOW = Date.UTC(2026, 11, 27);
const days = Object.fromEntries(Array.from({ length: 730 }, (_, i) => [new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10), 2]));
const events = comparisonEvents();
const ds: WalletDataset = { address: "demo", isDemo: true, fetchedAt: NOW, events, providers: [], dataWarnings: [], openPositions: [], fx: { source: "", rates: Object.fromEntries(JURISDICTIONS.map((j) => [j.currency, days])), missing: [] } };
const profile = { traderType: "individual" as const, otherIncomeLocal: 0 };
const ctx = (o: Partial<Context> = {}): Context => ({ dataset: ds, country: "IN", profile, now: NOW, ...o });
const A = `0x${"a1".repeat(20)}`;

describe("understanding questions", () => {
  it.each<[string, Intent]>([
    ["How much tax do I owe?", "tax"], [`${A}`, "tax"], ["find this wallet's taxation in full", "tax"],
    ["Show my 5 biggest losses", "search"], ["find all BTC trades", "search"], ["list my liquidations in August 2025", "search"], ["what funding did I pay", "search"],
    ["Do my losses count?", "levers"], ["Can I deduct fees?", "levers"], ["Do my losses and fees count?", "levers"],
    ["When do I file?", "deadline"], ["When do I file in the UK?", "deadline"], ["what is the deadline in Japan", "deadline"],
    ["Compare every country", "compare"], ["What if I made $10,000 more?", "whatif"], ["How is crypto taxed in India?", "rules"],
    ["What is missing?", "accuracy"], ["is this accurate", "accuracy"], ["What can you read?", "coverage"], ["How do you work?", "help"], ["do you support staking", "coverage"],
    ["my wallet was hacked", "stolen"], ["How much profit did I make?", "profit"], ["is it safe", "safety"], ["hello", "help"], ["Show my withdrawals", "search"], ["Show my latest trades", "search"], ["Show my 5 best trades", "search"],
  ])("%s", (text, intent) => expect(understand(text).intent).toBe(intent));

  it("reads countries, years, amounts and dates", () => {
    expect(understand("tax in Dubai").country).toBe("AE");
    expect(understand("tell us about tax").country).toBeUndefined();
    expect(understand("tax in the US for 2025")).toMatchObject({ country: "US", year: "2025" });
    expect(understand("tax for FY2025-26").year).toBe("2025-26");
    expect(understand("what if I lost 5k").amount).toBe(5000);
    expect(understand("trades on 2025-08-03").search.day).toEqual({ y: 2025, m: 7, d: 3 });
    expect(understand("may I deduct fees").search.month).toBeUndefined();
  });

  it("never repeats a secret", () => {
    const seed = "abandon ability able about above absent absorb abstract absurd abuse access accident";
    const q = understand(`my phrase ${seed}`);
    expect(q.intent).toBe("secret");
    expect(q.shown).not.toContain("abandon");
    const key = "4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318";
    expect(understand(key).shown).not.toContain(key);
    expect(answer(understand(key), ctx()).text[0]).toContain("can't find that transaction");
    expect(understand("how did you work out the tax from all those trades and why was the total higher than mine").intent).not.toBe("secret");
  });
});

describe("answers", () => {
  it("gives exactly the engine's tax", () => {
    const y = taxYearsWithActivity(jurisdiction("IN"), ds)[0];
    const tax = calculateTax(ds, "IN", y, profile).taxUsd!;
    expect(answer(understand("how much tax do I owe"), ctx()).text[0]).toContain(`$${Math.round(tax).toLocaleString("en-US")}`);
  });
  it("asks for what it needs", () => {
    expect(answer(understand("how much tax do I owe"), ctx({ dataset: undefined })).needs).toBe("wallet");
    expect(answer(understand("how much tax do I owe"), ctx({ country: undefined })).needs).toBe("country");
    expect(answer(understand("when do I file in Japan"), ctx({ dataset: undefined, country: undefined })).facts?.[0].value).toContain("15 March 2026");
  });
  it("finds, filters and orders trades", () => {
    const worst = answer(understand("show my 3 biggest losses"), ctx()).events!;
    expect(worst).toHaveLength(3);
    expect(answer(understand("top 2 best trades"), ctx()).events).toHaveLength(2);
    const losses = events.filter((e) => e.realizedPnlUsd < 0);
    expect(worst.every((e) => e.realizedPnlUsd < 0)).toBe(true);
    expect(worst[0].realizedPnlUsd - worst[0].feeUsd).toBeCloseTo(Math.min(...losses.map((e) => e.realizedPnlUsd - e.feeUsd)), 6);
    const btc = answer(understand("find all BTC trades"), ctx()).events!;
    expect(btc.length).toBe(events.filter((e) => /\bBTC\b/i.test(e.asset) || /btc/i.test(e.market?.name ?? "")).length);
    const aug = answer(understand("show trades in August"), ctx()).events!;
    expect(aug.length).toBe(events.filter((e) => new Date(e.timestamp).getUTCMonth() === 7).length);
    expect(answer(understand("find ZZZZ trades"), ctx()).text[0]).toContain("Nothing");
  });
  it("compares every country, lowest first", () => {
    const c = answer(understand("compare every country"), ctx()).countries!;
    expect(c).toHaveLength(JURISDICTIONS.length);
    expect(c.every((x, i) => i === 0 || x.usd >= c[i - 1].usd)).toBe(true);
  });
  it("answers every skill in every country without failing", () => {
    for (const j of JURISDICTIONS) for (const q of ["how much tax", "do my losses count", "what if I made $5k more", "when do I file", "how much profit did I make"]) {
      const r = answer(understand(q), ctx({ country: j.code }));
      expect(r.text.length, `${j.code} ${q}`).toBeGreaterThan(0);
      expect(JSON.stringify(r), `${j.code} ${q}`).not.toMatch(/\bNaN\b|undefined|Infinity/);
    }
  });
});
