import type { FxTable, WalletDataset } from "../engine/schema";
import { dedupe } from "../engine/summary";
import { FX_CURRENCIES } from "../fx/fx";
import { DydxDataProvider } from "../providers/dydx";
import { HyperliquidDataProvider } from "../providers/hyperliquid";
import type { DataProvider, ProviderHttp, ProviderResult } from "../providers/types";
import { meteredHttp } from "../server/http";
import { validateAddress } from "../validation";

/**
 * Protocols read from the visitor's own browser. Hyperliquid limits requests per IP and dYdX refuses
 * hosting providers, so a shared cloud server is often turned away (HTTP 429/403). Both allow direct
 * browser reads of public data. If the browser can't reach one, our server tries instead.
 */
export const DIRECT_PROVIDERS: DataProvider[] = [HyperliquidDataProvider, DydxDataProvider];

/** Without the custom User-Agent header: browsers set their own, and it would force a CORS preflight. */
const browserHttp: ProviderHttp = {
  getJson: (provider, url) => meteredHttp.getJson(provider, url),
  postJson: (provider, url, body) => meteredHttp.postJson(provider, url, body),
};

/** Add browser-read results to the server's dataset. A server result for the same protocol wins, unless it failed. */
export function mergeDirect(ds: WalletDataset, results: { id: string; protocol: string; result: ProviderResult }[]): { dataset: WalletDataset; added: boolean } {
  const use = results.filter(({ protocol }) => !ds.providers.some((p) => p.protocol === protocol && p.status !== "error"));
  if (!use.length) return { dataset: ds, added: false };
  const replaced = new Set<string>(use.map((u) => u.protocol));
  const { events } = dedupe([...ds.events, ...use.flatMap((u) => u.result.events)]);
  const counts = new Map(use.map((u) => [u.id, dedupe(u.result.events).events.length]));
  return {
    added: use.some((u) => u.result.events.length > 0),
    dataset: {
      ...ds,
      events,
      providers: [
        ...use.map((u) => ({ ...u.result.report, eventCount: counts.get(u.id) ?? 0, message: u.result.report.message ?? "Read directly by your browser" })),
        ...ds.providers.filter((p) => !replaced.has(p.protocol)),
      ],
      dataWarnings: [...use.flatMap((u) => u.result.warnings), ...ds.dataWarnings.filter((w) => !use.some((u) => w.startsWith(`${u.id}: data retrieval failed`)))],
      openPositions: [...use.flatMap((u) => u.result.openPositions), ...ds.openPositions.filter((o) => !replaced.has(o.protocol))],
    },
  };
}

/** Our API's JSON, or a readable error when the host answered instead (a timeout page isn't JSON). */
export async function readReply<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (res.ok && body) return body;
  if (body?.error) throw new Error(body.error);
  throw new Error(res.status === 504 ? "This wallet took too long to read. Try again in a minute." : `The server didn't answer properly (${res.status}). Try again in a minute.`);
}

const post = (url: string, body: unknown) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** One wallet: the server reads most protocols while the browser reads the direct ones. */
export async function analyseWallet(address: string, refresh: boolean): Promise<{ dataset: WalletDataset; needsFx: boolean }> {
  const kind = validateAddress(address).kind;
  const direct = DIRECT_PROVIDERS.filter((p) => kind && p.supports(kind));
  const ask = (skip: string[], again = refresh) => post("/api/analyze", { address, refresh: again, skip }).then((r) => readReply<WalletDataset>(r));
  const now = Date.now();
  const [server, ...reads] = await Promise.allSettled([ask(direct.map((p) => p.id)), ...direct.map((p) => p.fetch(address, { http: browserHttp, now }))]);
  if (server.status === "rejected") throw server.reason;
  const results = direct.flatMap((p, i) => {
    const r = reads[i];
    return r.status === "fulfilled" ? [{ id: p.id, protocol: p.protocol, result: r.value as ProviderResult }] : [];
  });
  // The browser couldn't reach one (blocked network, ad blocker): have the server read it
  const base = results.length < direct.length ? await ask(results.map((r) => r.id), false) : (server.value as WalletDataset);
  const { dataset, added } = mergeDirect(base, results);
  return { dataset, needsFx: added };
}

/** Exchange rates for these event times. Only the days are sent, never the trades. */
export async function fetchRates(times: number[]): Promise<FxTable> {
  const days = new Map<number, number>();
  for (const t of times) days.set(Math.floor(t / 86_400_000), t);
  return readReply<FxTable>(await post("/api/fx", { times: [...days.values()] }));
}

/** A combined dataset with rates covering every event; a warning instead if rates can't be fetched. */
export async function withRates(ds: WalletDataset): Promise<WalletDataset> {
  try {
    return { ...ds, fx: await fetchRates(ds.events.map((e) => e.timestamp)) };
  } catch (e) {
    return {
      ...ds,
      fx: { source: "unavailable", rates: {}, missing: [...FX_CURRENCIES] },
      dataWarnings: [...ds.dataWarnings, `Historical FX rates unavailable (${(e as Error).message}) — local-currency tax cannot be computed.`],
    };
  }
}
