import { describe, expect, it } from "vitest";
import { summarize } from "../engine/summary";
import { validateAddress } from "../validation";
import { DydxDataProvider, normalizeDydx, type DydxFill, type DydxFunding } from "./dydx";
import type { ProviderHttp } from "./types";

const A = "dydx18tkxrnrkqc2t0lr3zxr5g6a4hdvqksylxqje4r";
const fill = (o: Partial<DydxFill>): DydxFill => ({
  id: "f1", side: "BUY", type: "LIMIT", market: "ETH-USD", price: "2000", size: "1", fee: "1", createdAt: "2026-01-01T00:00:00Z", createdAtHeight: "1", subaccountNumber: 0, ...o,
});
const fund = (o: Partial<DydxFunding>): DydxFunding => ({ createdAt: "2026-01-01T01:00:00Z", createdAtHeight: "2", ticker: "ETH-USD", payment: "-0.5", subaccountNumber: "0", ...o });

describe("dYdX v4", () => {
  it("rebuilds realized P&L from fills, with rebates and funding", () => {
    const ev = normalizeDydx(A, 0, [
      fill({ id: "c", side: "SELL", price: "2300", size: "2", fee: "-0.2", createdAtHeight: "3" }),
      fill({ id: "a" }),
      fill({ id: "b", price: "2200", createdAtHeight: "2" }),
    ], [fund({})]);
    const close = ev.find((e) => e.id === "dydx-c")!;
    expect(close).toMatchObject({ type: "PERP_CLOSE", realizedPnlUsd: 400, feeUsd: -0.2, asset: "ETH" });
    expect(summarize(ev).netTradingResult).toBeCloseTo(400 - 1 - 1 + 0.2 - 0.5, 6);
  });

  it("labels a forced close as a liquidation", () => {
    const ev = normalizeDydx(A, 0, [fill({ id: "a" }), fill({ id: "b", side: "SELL", type: "LIQUIDATED", price: "1500", createdAtHeight: "2" })], []);
    expect(ev[1]).toMatchObject({ type: "LIQUIDATION", realizedPnlUsd: -500 });
  });

  it("reads every page by page number (the height cursor is ignored by fundingPayments)", async () => {
    const all = Array.from({ length: 2_300 }, (_, i) => fund({ createdAtHeight: String(i + 1) }));
    const http = {
      getJson: async (_p: string, url: string) => {
        const u = new URL(url);
        if (u.pathname.includes("/addresses/")) return { subaccounts: [{ subaccountNumber: 0 }] };
        if (u.pathname.endsWith("/fills")) return { fills: [] };
        const page = Number(u.searchParams.get("page"));
        return { fundingPayments: all.slice((page - 1) * 1000, page * 1000), totalResults: all.length };
      },
    } as unknown as ProviderHttp;
    const r = await DydxDataProvider.fetch(A, { http, now: Date.now() });
    expect(r.events).toHaveLength(2_300);
    expect(r.warnings).toEqual([]);
  });

  it("recognises dYdX addresses", () => {
    expect(validateAddress(A)).toMatchObject({ ok: true, kind: "dydx" });
    expect(validateAddress("dydx1abc").ok).toBe(false);
  });
});
