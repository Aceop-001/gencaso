import type { ProviderHttp } from "../providers/types";

/**
 * Metered HTTP client (also used in the browser by lib/client/direct.ts). Every outbound data request goes through here so API
 * consumption is tracked per provider and spaced per host.
 */

export interface UsageRecord {
  provider: string;
  requests: number;
  errors: number;
  bytes: number;
  lastAt: number;
}

const g = globalThis as unknown as { __gencasoUsage?: Map<string, UsageRecord>; __gencasoLastHit?: Map<string, number> };
const usage = (g.__gencasoUsage ??= new Map());
const lastHit = (g.__gencasoLastHit ??= new Map());

// surf: Surf's Data API allows 100 requests/min per key, so backfill requests are spaced 600 ms apart.
const MIN_INTERVAL_MS: Record<string, number> = { hyperliquid: 60, polymarket: 120, bulk: 100, hertzflow: 100, opensea: 250, dydx: 800, blockscout: 150, surf: 600, coinbase: 120, fx: 0, "fx-cdn": 0 };
const TIMEOUT_MS: Record<string, number> = { fx: 8_000, "fx-cdn": 8_000, blockscout: 12_000, news: 8_000 };

/** "blockscout-base" → "blockscout": per-host names share their family's pacing and timeout. */
const family = (provider: string) => provider.split("-")[0];

export function getUsage(): UsageRecord[] {
  return [...usage.values()];
}

function record(provider: string, ok: boolean, bytes: number) {
  const u = usage.get(provider) ?? { provider, requests: 0, errors: 0, bytes: 0, lastAt: 0 };
  u.requests++;
  if (!ok) u.errors++;
  u.bytes += bytes;
  u.lastAt = Date.now();
  usage.set(provider, u);
}

async function throttle(provider: string) {
  const gap = MIN_INTERVAL_MS[provider] ?? MIN_INTERVAL_MS[family(provider)] ?? 100;
  const wait = (lastHit.get(provider) ?? 0) + gap - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastHit.set(provider, Date.now());
}

/** Rate-limited (429) or temporarily unavailable (5xx): worth waiting and trying again. */
const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const RETRY_DELAYS_MS = [1_500, 4_000];
/** These limit by the minute, so a 429 needs a longer wait than the usual backoff. */
const PATIENT_429_MS: Record<string, number[]> = { hyperliquid: [1_500, 5_000, 15_000, 30_000], dydx: [2_000, 6_000, 12_000, 20_000] };
const MAX_RETRY_AFTER_MS = 8_000;

/** Wait time for a retry: the server's Retry-After (seconds or HTTP date) if sane, else our backoff. */
export function retryDelay(res: Response, attempt: number, now = Date.now(), delays = RETRY_DELAYS_MS): number {
  const h = res.headers.get("retry-after");
  if (h) {
    const s = Number(h);
    const ms = Number.isFinite(s) ? s * 1000 : Date.parse(h) - now;
    if (Number.isFinite(ms) && ms >= 0) return Math.min(ms, MAX_RETRY_AFTER_MS);
  }
  return delays[Math.min(attempt, delays.length - 1)];
}

async function requestText(provider: string, url: string, init?: RequestInit): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    await throttle(provider);
    let res: Response;
    try {
      res = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS[provider] ?? TIMEOUT_MS[family(provider)] ?? 20_000) });
    } catch (e) {
      record(provider, false, 0);
      throw new Error(`${provider}: network error (${(e as Error).message})`);
    }
    const text = await res.text();
    record(provider, res.ok, text.length);
    if (res.ok) return text;
    const delays = (res.status === 429 && PATIENT_429_MS[family(provider)]) || RETRY_DELAYS_MS;
    if (RETRYABLE.has(res.status) && attempt < delays.length) {
      await new Promise((r) => setTimeout(r, retryDelay(res, attempt, Date.now(), delays)));
      continue;
    }
    throw new Error(`${provider}: HTTP ${res.status}`);
  }
}

const request = async <T>(provider: string, url: string, init?: RequestInit) => JSON.parse(await requestText(provider, url, init)) as T;

/** For feeds that aren't JSON. */
export const getText = (provider: string, url: string) => requestText(provider, url);

export const meteredHttp: ProviderHttp = {
  getJson: (provider, url, headers) => request(provider, url, headers ? { headers } : undefined),
  postJson: (provider, url, body) =>
    request(provider, url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
};
