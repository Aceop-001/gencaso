import { round } from "../engine/positions";
import type { FinancialEvent } from "../engine/schema";
import type { DataProvider, ProviderResult } from "./types";

/**
 * JupiterPerpsDataProvider — Jupiter Perpetuals (Solana), read-only, from the public API the Jupiter app
 * uses: `GET https://perps-api.jup.ag/v1/trades?walletAddress=&start=&end=` (no key; OpenAPI spec at
 * https://perps-api.jup.ag/v1/docs).
 *
 * - Each trade is an Increase or Decrease of a SOL/ETH/BTC position; `pnl` is the realized P&L before
 *   fees, `fee` the fees paid (base + borrow + price impact + liquidation penalty), all in USD.
 * - Borrow fees are Jupiter's funding-like cost of holding a position, so they go into funding (negative);
 *   the rest of `fee` is the trading fee. Net result is unchanged.
 * - Verified 2026-11-07 on three of the week's top SOL traders: the sum of `pnl` over the week equals
 *   Jupiter's own weekly `totalPnlUsd` (top-traders) exactly. The API ignores its date filters, so the
 *   whole history is paged and filtered locally.
 */

const API = "https://perps-api.jup.ag/v1";
const PAGE = 100;
const MAX_PAGES = 100;
const HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; Gencaso/1.0)", accept: "application/json" };

export interface JupTrade {
  positionName: string;
  positionPubkey: string;
  side: "long" | "short";
  action: "Increase" | "Decrease";
  orderType: "Market" | "Trigger" | "Liquidation";
  price: string;
  size: string;
  pnl: string | null;
  fee: string;
  borrowFee: string;
  createdTime: number;
  txHash: string;
}

const n = (x?: string | null) => Number(x ?? 0) || 0;

/** Turn a wallet's Jupiter trades into Gencaso events (oldest first). */
export function normalizeJupiter(account: string, trades: JupTrade[]): FinancialEvent[] {
  const lastIncrease = new Map<string, number>();
  const out: FinancialEvent[] = [];
  for (const t of [...trades].sort((a, b) => a.createdTime - b.createdTime || a.txHash.localeCompare(b.txHash))) {
    const ts = t.createdTime * 1000;
    const borrow = n(t.borrowFee);
    const base = {
      id: `jup-${t.txHash}-${t.positionPubkey}-${t.action}`,
      protocol: "jupiter-perps" as const,
      chain: "solana",
      account,
      timestamp: ts,
      category: "perp" as const,
      asset: t.positionName.replace(/-PERP$/, ""),
      market: { id: t.positionPubkey, name: `${t.positionName} · ${t.side}` },
      quantity: round(n(t.size), 2), // USD size, as Jupiter reports it
      price: n(t.price) || undefined,
      feeUsd: round(n(t.fee) - borrow, 6),
      fundingUsd: round(-borrow, 6),
      fiat: { currency: "USD" as const, source: "Jupiter Perps API (USD)" },
      source: "Jupiter Perps API · trades",
      txHash: t.txHash,
      verification: "verified" as const,
      confidence: 1,
    };
    if (t.action === "Increase") {
      lastIncrease.set(t.positionPubkey, ts);
      out.push({ ...base, type: "PERP_INCREASE", realizedPnlUsd: 0 });
    } else {
      out.push({
        ...base,
        type: t.orderType === "Liquidation" ? "LIQUIDATION" : "PERP_CLOSE",
        realizedPnlUsd: round(n(t.pnl), 6),
        // Most recent increase: a conservative (shorter) holding period
        openedAt: lastIncrease.get(t.positionPubkey),
      });
    }
  }
  return out;
}

export const JupiterPerpsDataProvider: DataProvider = {
  id: "jupiter-perps",
  protocol: "jupiter-perps",
  supports: (kind) => kind === "solana",
  async fetch(address, ctx): Promise<ProviderResult> {
    const trades: JupTrade[] = [];
    let requests = 0;
    let total = 0;
    let truncated = true;
    for (let p = 0; p < MAX_PAGES; p++) {
      const d = await ctx.http.getJson<{ dataList: JupTrade[]; count: number }>("jupiter", `${API}/trades?walletAddress=${address}&start=${p * PAGE}&end=${(p + 1) * PAGE}`, HEADERS);
      requests++;
      total = d.count ?? total;
      trades.push(...(d.dataList ?? []));
      if (!d.dataList?.length || d.dataList.length < PAGE || trades.length >= total) {
        truncated = false;
        break;
      }
    }
    const events = normalizeJupiter(address, trades);
    const warnings = truncated ? [`Jupiter Perps history stopped at ${(MAX_PAGES * PAGE).toLocaleString()} trades — older trades may be missing.`] : [];
    return {
      events,
      openPositions: [],
      warnings,
      report: {
        provider: "JupiterPerpsDataProvider",
        protocol: "jupiter-perps",
        status: events.length ? "ok" : "empty",
        eventCount: events.length,
        requests,
        fromCache: false,
        message: events.length ? undefined : "No Jupiter Perps trades for this address.",
        limitations: [
          "Borrow fees are shown as funding (Jupiter's cost of holding a position).",
          "Holding period uses the position's most recent increase (Jupiter reuses one position account per market and side).",
          "History is whatever Jupiter's API returns for the wallet.",
        ],
      },
    };
  },
};
