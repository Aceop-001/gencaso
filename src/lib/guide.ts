import { CLOSING_TYPES, type FinancialEvent, type WalletDataset } from "./engine/schema";
import { protocolById } from "./registry";
import { calculateTax, type CountryCode, type TaxProfile, type TaxYear } from "./tax";

/**
 * What moves this person's tax. Every answer is the same tax engine run again on slightly changed
 * trades, and compared with the real result: no rules of thumb, and no advice about what to trade.
 */
export interface Lever {
  id: "losses" | "costs" | "status" | "hold" | "open";
  title: string;
  /** Change in tax, USD: negative means less tax */
  effect: number;
  body: string;
}

const LONG_HOLD_MS = 370 * 86_400_000; // safely past every one-year rule
const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
const inYear = (e: FinancialEvent, y: TaxYear) => e.timestamp >= y.start && e.timestamp < y.end;

/** A made-up closing trade. Dated like the last real one, so an exchange rate exists for it. */
function closing(ds: WalletDataset, year: TaxYear, id: string, pnl: number, size: number, category: "perp" | "prediction" | "nft"): FinancialEvent {
  const last = ds.events.reduce((t, e) => (inYear(e, year) && e.timestamp > t ? e.timestamp : t), year.start);
  return {
    id: `what-if:${id}`, protocol: "mock", chain: "none", account: ds.address, timestamp: last, category,
    type: category === "perp" ? "PERP_CLOSE" : category === "prediction" ? "PM_SELL" : "NFT_SELL",
    asset: "what-if", market: { id: `what-if:${id}`, name: "What if" }, quantity: 1,
    entryValueUsd: size, exitValueUsd: Math.max(0, size + pnl), realizedPnlUsd: pnl, feeUsd: 0, fundingUsd: 0,
    fiat: { currency: "USD", source: "what-if" }, source: "what-if", verification: "mock", confidence: 1,
  };
}

/** Average size of this year's closed perp trades: countries that tax turnover need a trade size. */
function usualSize(ds: WalletDataset, year: TaxYear) {
  const c = ds.events.filter((e) => inYear(e, year) && e.category === "perp" && CLOSING_TYPES.has(e.type));
  return c.length ? c.reduce((a, e) => a + Math.abs(e.exitValueUsd ?? e.quantity * (e.price ?? 0)), 0) / c.length : 0;
}

/** Tax (USD) if one more perp trade had closed this year with this profit or loss. */
export function taxWithExtra(ds: WalletDataset, code: CountryCode, year: TaxYear, profile: TaxProfile, pnl: number): number | null {
  const events = pnl === 0 ? ds.events : [...ds.events, closing(ds, year, "extra", pnl, usualSize(ds, year), "perp")];
  return calculateTax({ ...ds, events }, code, year, profile).taxUsd;
}

export function levers(ds: WalletDataset, code: CountryCode, countryName: string, year: TaxYear, profile: TaxProfile): Lever[] {
  const base = calculateTax(ds, code, year, profile).taxUsd;
  if (base === null) return [];
  const taxOf = (events: FinancialEvent[], p = profile) => calculateTax({ ...ds, events }, code, year, p).taxUsd ?? base;
  const mine = ds.events.filter((e) => inYear(e, year));
  const out: Lever[] = [];
  const none = (n: number) => Math.abs(n) < 0.5;
  const idle = base < 0.5 ? "There's no tax to lower this year, with or without them." : `They don't lower your tax in ${countryName} this year.`;

  // Without the losing trades, how much more would the tax be?
  const isLoss = (e: FinancialEvent) => inYear(e, year) && CLOSING_TYPES.has(e.type) && e.realizedPnlUsd < 0;
  const lost = -mine.filter(isLoss).reduce((a, e) => a + e.realizedPnlUsd, 0);
  if (lost >= 1) {
    const saved = taxOf(ds.events.filter((e) => !isLoss(e))) - base;
    out.push({
      id: "losses", title: `Your ${usd(lost)} of losing trades`, effect: -saved,
      body: none(saved) ? idle : saved > 0 ? "They already lower your tax by this much." : "Here they add to your tax, because the tax is on each sale and not on profit.",
    });
  }

  const paid = mine.reduce((a, e) => a + Math.max(0, e.feeUsd) + Math.max(0, -e.fundingUsd), 0);
  if (paid >= 1) {
    const free = ds.events.map((e) => (inYear(e, year) && (e.feeUsd > 0 || e.fundingUsd < 0) ? { ...e, feeUsd: Math.min(0, e.feeUsd), fundingUsd: Math.max(0, e.fundingUsd) } : e));
    const saved = taxOf(free) - base;
    out.push({
      id: "costs", title: `Your ${usd(paid)} of fees and funding`, effect: -saved,
      body: none(saved) ? idle : "They already lower your tax by this much.",
    });
  }

  const business = profile.traderType === "business";
  const status = taxOf(ds.events, { ...profile, traderType: business ? "individual" : "business" }) - base;
  out.push({
    id: "status", title: business ? "Being taxed as an individual investor" : "Being taxed as a business or trader", effect: status,
    body: none(status) ? "It makes no difference to this estimate." : "This depends on how you trade and what the law says. It isn't a free choice, so ask an accountant which one fits you.",
  });

  const quick = (e: FinancialEvent) => e.type === "NFT_SELL" && inYear(e, year) && e.openedAt !== undefined && e.timestamp - e.openedAt < LONG_HOLD_MS;
  const quickCount = mine.filter(quick).length;
  if (quickCount) {
    const diff = taxOf(ds.events.map((e) => (quick(e) ? { ...e, openedAt: e.timestamp - LONG_HOLD_MS } : e))) - base;
    out.push({
      id: "hold", title: `Holding ${quickCount === 1 ? "that NFT" : `those ${quickCount} NFTs`} for over a year`, effect: diff,
      body: none(diff) ? "How long you held them makes no difference to this estimate." : "The same sales at the same prices, if you had held each one for more than a year first.",
    });
  }

  // Only while the year is still running can closing a position change its tax
  const open = ds.openPositions.filter((p) => p.unrealizedPnlUsd !== undefined);
  if (open.length && ds.fetchedAt >= year.start && ds.fetchedAt < year.end) {
    const total = open.reduce((a, p) => a + p.unrealizedPnlUsd!, 0);
    const closed = open.map((p, i) => closing(ds, year, `open-${i}`, p.unrealizedPnlUsd!, Math.abs(p.quantity * p.avgEntryPrice), protocolById(p.protocol)?.category ?? "perp"));
    out.push({
      id: "open", title: `Closing ${open.length === 1 ? "your open position" : `your ${open.length} open positions`} now`, effect: taxOf([...ds.events, ...closed]) - base,
      body: `Together they stand at ${total < 0 ? "a loss" : "a profit"} of ${usd(Math.abs(total))}. They aren't taxed until they close.`,
    });
  }
  return out;
}
