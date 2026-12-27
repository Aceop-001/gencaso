import { afterEach, describe, expect, it, vi } from "vitest";
import type { FinancialEvent, WalletDataset } from "../engine/schema";
import type { ProviderResult } from "../providers/types";
import { analyseWallet, fetchRates, mergeDirect } from "./direct";

const ev = (id: string, timestamp: number) => ({ id, timestamp, protocol: "hyperliquid", account: "0x1" }) as FinancialEvent;
const report = (status: "ok" | "error" | "empty") => ({ provider: "x", protocol: "hyperliquid" as const, status, eventCount: 0, requests: 1, fromCache: false, limitations: [] });
const ds = (o: Partial<WalletDataset> = {}): WalletDataset => ({ address: "0x1", isDemo: false, fetchedAt: 1, events: [], providers: [], dataWarnings: [], openPositions: [], fx: { source: "none", rates: {}, missing: [] }, ...o });
const result = (events: FinancialEvent[]): ProviderResult => ({ events, openPositions: [], warnings: [], report: report("ok") });
const hl = (events: FinancialEvent[]) => [{ id: "hyperliquid", protocol: "hyperliquid", result: result(events) }];

afterEach(() => vi.unstubAllGlobals());

describe("browser-read protocols", () => {
  it("adds events once, in time order", () => {
    const { dataset, added } = mergeDirect(ds({ events: [ev("s", 2)] }), hl([ev("b", 3), ev("a", 1), ev("a", 1)]));
    expect(added).toBe(true);
    expect(dataset.events.map((e) => e.id)).toEqual(["a", "s", "b"]);
    expect(dataset.providers[0].eventCount).toBe(2);
  });

  it("replaces a failed server read and its warning, but never a good one", () => {
    const failed = ds({ providers: [report("error")], dataWarnings: ["hyperliquid: data retrieval failed (hyperliquid: HTTP 429)."] });
    const fixed = mergeDirect(failed, hl([ev("a", 1)])).dataset;
    expect(fixed.providers.map((p) => p.status)).toEqual(["ok"]);
    expect(fixed.dataWarnings).toEqual([]);
    const good = ds({ providers: [report("ok")], events: [ev("s", 1)] });
    expect(mergeDirect(good, hl([ev("a", 1)])).dataset).toBe(good);
  });

  it("asks the server when the browser can't reach the protocol", async () => {
    const skips: unknown[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (!url.startsWith("/api/analyze")) throw new TypeError("blocked");
      const { skip } = JSON.parse(String(init.body));
      skips.push(skip);
      return Response.json(ds(skip.length ? {} : { events: [ev("s", 1)], providers: [report("ok")] }));
    });
    const r = await analyseWallet("0xdfc24b077bc1425ad1dea75bcb6f8158e10df303", false);
    expect(skips).toEqual([["hyperliquid"], []]);
    expect(r.dataset.events).toHaveLength(1);
    expect(r.needsFx).toBe(false);
  });

  it("sends one time per day for exchange rates", async () => {
    let sent: number[] = [];
    vi.stubGlobal("fetch", async (_u: string, init: RequestInit) => ((sent = JSON.parse(String(init.body)).times), Response.json({ source: "x", rates: {}, missing: [] })));
    await fetchRates([1, 2, 3, 86_400_001]);
    expect(sent).toEqual([3, 86_400_001]);
  });
});
