import { PositionBook, round } from "../engine/positions";
import type { EventType, FinancialEvent } from "../engine/schema";
import type { DataProvider, ProviderHttp, ProviderResult } from "./types";

/**
 * DydxDataProvider — dYdX v4 (dYdX Chain) perpetuals, read-only, from dYdX's public indexer (no key):
 *   GET https://indexer.dydx.trade/v4/addresses/{address}            → subaccounts
 *   GET /fills?address=&subaccountNumber=&limit=&page=
 *   GET /fundingPayments?address=&subaccountNumber=&limit=&page=
 *
 * Fills carry price, size, side and fee but not realized P&L, so realized P&L is rebuilt per subaccount
 * and market with the weighted-average position engine. Funding payments are taken as dYdX reports them.
 * Check (2026-12-27): for subaccounts with no open position, realized + funding − fees equals dYdX's own
 * historical-pnl totalPnl at the same moment.
 */

const API = "https://indexer.dydx.trade/v4";
const PAGE = 1000;
const MAX_PAGES = 100;
const HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; Gencaso/1.0)", accept: "application/json" };

export interface DydxFill {
  id: string;
  side: "BUY" | "SELL";
  type: string;
  market: string;
  price: string;
  size: string;
  fee: string;
  createdAt: string;
  createdAtHeight: string;
  subaccountNumber: number;
}
export interface DydxFunding {
  createdAt: string;
  createdAtHeight: string;
  ticker: string;
  payment: string;
  subaccountNumber: string | number;
}

const TYPE: Record<string, EventType> = { OPEN: "PERP_OPEN", INCREASE: "PERP_INCREASE", REDUCE: "PERP_REDUCE", CLOSE: "PERP_CLOSE", FLIP: "PERP_FLIP" };
const FORCED = new Set(["LIQUIDATED", "LIQUIDATION", "DELEVERAGED", "OFFSETTING"]);

/** One subaccount's fills and funding → events, realized P&L rebuilt with weighted-average cost. */
export function normalizeDydx(address: string, subaccount: number, fills: DydxFill[], funding: DydxFunding[]): FinancialEvent[] {
  const book = new PositionBook();
  const out: FinancialEvent[] = [];
  const sorted = [...fills].sort((a, b) => Number(a.createdAtHeight) - Number(b.createdAtHeight) || a.id.localeCompare(b.id));
  for (const f of sorted) {
    const ts = Date.parse(f.createdAt);
    const r = book.apply({ key: `${subaccount}:${f.market}`, timestamp: ts, side: f.side === "BUY" ? 1 : -1, quantity: Number(f.size), price: Number(f.price) });
    const closing = r.closedQuantity > 0;
    out.push({
      id: `dydx-${f.id}`,
      protocol: "dydx",
      chain: "dYdX Chain",
      account: address,
      timestamp: ts,
      category: "perp",
      type: closing && FORCED.has(f.type) ? "LIQUIDATION" : TYPE[r.transition],
      asset: f.market.replace(/-USD$/, ""),
      market: { id: `${subaccount}:${f.market}`, name: `${f.market}${subaccount ? ` · subaccount ${subaccount}` : ""}` },
      quantity: Number(f.size),
      price: Number(f.price),
      entryValueUsd: closing ? round(r.entryValue, 6) : undefined,
      exitValueUsd: closing ? round(r.exitValue, 6) : undefined,
      realizedPnlUsd: round(r.realizedPnl, 6),
      feeUsd: Number(f.fee) || 0,
      fundingUsd: 0,
      openedAt: closing ? r.openedAt : undefined,
      fiat: { currency: "USD", source: "dYdX indexer (USDC)" },
      source: "dYdX v4 indexer · fills",
      verification: "estimated",
      confidence: 0.98,
      notes: FORCED.has(f.type) ? `dYdX fill type ${f.type}` : undefined,
    });
  }
  for (const p of funding) {
    const amt = Number(p.payment) || 0;
    if (!amt) continue;
    out.push({
      id: `dydx-funding-${subaccount}-${p.ticker}-${p.createdAtHeight}`,
      protocol: "dydx",
      chain: "dYdX Chain",
      account: address,
      timestamp: Date.parse(p.createdAt),
      category: "perp",
      type: "FUNDING",
      asset: p.ticker.replace(/-USD$/, ""),
      market: { id: `${subaccount}:${p.ticker}`, name: p.ticker },
      quantity: 0,
      realizedPnlUsd: 0,
      feeUsd: 0,
      fundingUsd: amt,
      fiat: { currency: "USD", source: "dYdX indexer (USDC)" },
      source: "dYdX v4 indexer · fundingPayments",
      verification: "verified",
      confidence: 1,
    });
  }
  return out;
}

/** Page with dYdX's page=N (1-based) cursor — the height cursor is ignored by /fundingPayments. */
async function pageAll<T>(http: ProviderHttp, base: string, id: (x: T) => string, key: string, counter: { n: number }) {
  const seen = new Map<string, T>();
  let truncated = true;
  for (let p = 1; p <= MAX_PAGES; p++) {
    const res = await http.getJson<Record<string, unknown>>("dydx", `${base}&limit=${PAGE}&page=${p}`, HEADERS);
    counter.n++;
    const rows = (res[key] as T[] | undefined) ?? [];
    for (const r of rows) seen.set(id(r), r);
    const total = typeof res.totalResults === "number" ? res.totalResults : undefined;
    if (rows.length < PAGE || (total !== undefined && p * PAGE >= total)) {
      truncated = false;
      break;
    }
  }
  return { rows: [...seen.values()], truncated };
}

export const DydxDataProvider: DataProvider = {
  id: "dydx",
  protocol: "dydx",
  supports: (kind) => kind === "dydx",
  async fetch(address, ctx): Promise<ProviderResult> {
    const counter = { n: 0 };
    let subs: { subaccountNumber: number }[] = [];
    try {
      subs = (await ctx.http.getJson<{ subaccounts: { subaccountNumber: number }[] }>("dydx", `${API}/addresses/${address}`, HEADERS)).subaccounts ?? [];
      counter.n++;
    } catch (e) {
      if (!/HTTP 404/.test((e as Error).message)) throw e;
    }
    const events: FinancialEvent[] = [];
    const warnings: string[] = [];
    for (const { subaccountNumber: sub } of subs) {
      const q = `?address=${address}&subaccountNumber=${sub}`;
      const fills = await pageAll<DydxFill>(ctx.http, `${API}/fills${q}`, (f) => f.id, "fills", counter);
      const funding = await pageAll<DydxFunding>(ctx.http, `${API}/fundingPayments${q}`, (f) => `${f.ticker}|${f.createdAtHeight}`, "fundingPayments", counter);
      if (fills.truncated || funding.truncated) warnings.push(`dYdX subaccount ${sub}: history stopped at ${(MAX_PAGES * PAGE).toLocaleString()} records — older trades may be missing.`);
      events.push(...normalizeDydx(address, sub, fills.rows, funding.rows));
    }
    return {
      events,
      openPositions: [],
      warnings,
      report: {
        provider: "DydxDataProvider",
        protocol: "dydx",
        status: events.length ? "ok" : "empty",
        eventCount: events.length,
        requests: counter.n,
        fromCache: false,
        message: events.length ? undefined : subs.length ? "No dYdX trades for this address." : "No dYdX account for this address.",
        limitations: [
          "Realized P&L is rebuilt from fills with weighted-average cost (dYdX's fills don't carry it).",
          "Each subaccount (including isolated-margin ones) is tracked separately.",
        ],
      },
    };
  },
};
