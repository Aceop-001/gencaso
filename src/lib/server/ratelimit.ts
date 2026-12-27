/** Per-client token bucket for the analyse endpoint (in-memory; swap for Redis when horizontally scaled). */
const g = globalThis as unknown as { __gencasoBuckets?: Map<string, { tokens: number; at: number }> };
const buckets = (g.__gencasoBuckets ??= new Map());

const CAPACITY = 10; // a 5-wallet report can need a second request per wallet
const REFILL_PER_MS = 10 / 60_000; // 10 analyses per minute

export function allow(clientId: string, now = Date.now()): { ok: boolean; retryAfterS: number } {
  // Buckets idle for a minute are full again, so forgetting them changes nothing
  if (buckets.size > 5_000) for (const [k, v] of buckets) if (now - v.at > 60_000) buckets.delete(k);
  const b = buckets.get(clientId) ?? { tokens: CAPACITY, at: now };
  b.tokens = Math.min(CAPACITY, b.tokens + (now - b.at) * REFILL_PER_MS);
  b.at = now;
  if (b.tokens < 1) {
    buckets.set(clientId, b);
    return { ok: false, retryAfterS: Math.ceil((1 - b.tokens) / REFILL_PER_MS / 1000) };
  }
  b.tokens -= 1;
  buckets.set(clientId, b);
  return { ok: true, retryAfterS: 0 };
}
