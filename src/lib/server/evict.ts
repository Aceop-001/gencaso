/** Drop the oldest entries (Map order) until the total weight fits. The newest entry always stays. */
export function evictOldest<K, V>(map: Map<K, V>, weight: (v: V) => number, max: number) {
  let total = 0;
  for (const v of map.values()) total += weight(v);
  for (const [k, v] of map) {
    if (total <= max || map.size <= 1) return;
    map.delete(k);
    total -= weight(v);
  }
}
