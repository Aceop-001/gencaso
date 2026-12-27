import type { FinancialEvent, FxTable, WalletDataset } from "./engine/schema";
import { buildMockEvents } from "./providers/mock";
import { calculateTax, JURISDICTIONS, taxYearsWithActivity, type CountryCode } from "./tax";

/** Demo trades are small; at this size they pass the tax-free allowances, so the rules show. */
const SCALE = 40;
/** July to December 2025 falls inside a single tax year in every supported country. */
const FROM = Date.UTC(2025, 6, 7);
const TO = Date.UTC(2025, 11, 31);

const times = (n: number | undefined) => (n === undefined ? undefined : n * SCALE);

/** Made-up trades for the homepage comparison: the demo wallet's, scaled up, over one shared half-year. */
export function comparisonEvents(): FinancialEvent[] {
  return buildMockEvents()
    .events.filter((e) => e.timestamp >= FROM && e.timestamp < TO)
    .map((e) => ({
      ...e,
      quantity: e.quantity * SCALE,
      entryValueUsd: times(e.entryValueUsd),
      exitValueUsd: times(e.exitValueUsd),
      realizedPnlUsd: e.realizedPnlUsd * SCALE,
      feeUsd: e.feeUsd * SCALE,
      fundingUsd: e.fundingUsd * SCALE,
      amountUsd: times(e.amountUsd),
    }));
}

/** Tax on those same trades in every country, from the same engine the results page uses. */
export function compareCountries(events: FinancialEvent[], fx: FxTable, now: number): Map<CountryCode, number> {
  const ds: WalletDataset = { address: "demo", isDemo: true, fetchedAt: now, events, providers: [], dataWarnings: [], openPositions: [], fx };
  const out = new Map<CountryCode, number>();
  for (const j of JURISDICTIONS) {
    const tax = calculateTax(ds, j.code, taxYearsWithActivity(j, ds)[0], { traderType: "individual", otherIncomeLocal: 0 }).taxUsd;
    if (tax !== null) out.set(j.code, tax);
  }
  return out;
}
