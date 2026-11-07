import type { FinancialEvent } from "../engine/schema";
import { rateOn } from "../fx/fx";
import { STABLES } from "../spot/engine";
import type { TaxInput } from "./types";

/**
 * Spot (DEX swap) gains in a country's own currency and cost-basis method.
 *
 * The spot engine records every buy, sale and free in/out movement of traded tokens. Here they are
 * replayed over the whole history (not just the tax year), because the cost of a token sold this year
 * may come from a purchase years ago:
 *   - purchases are converted to local currency at the purchase date, sales at the sale date;
 *   - "fifo": oldest coins first, and a sale spanning several purchases is split into slices, so each
 *     slice keeps its own holding period (US long/short term, Germany's one-year rule, AU discount);
 *   - "average": moving weighted-average cost per token.
 * Coins with no known cost (arrived for free or transferred in) are never given a made-up cost: the
 * gain on that part is left out and counted, except dollar stablecoins, taken at $1 each.
 */

export type SpotMethod = "fifo" | "average";

export interface SpotSlice {
  /** The sale event this slice belongs to */
  e: FinancialEvent;
  qty: number;
  proceeds: number;
  /** Local-currency cost; null = unknown */
  cost: number | null;
  /** ms held (FIFO: from this slice's purchase); undefined when unknown or for average cost */
  heldMs?: number;
}

export interface SpotSale {
  e: FinancialEvent;
  proceeds: number;
  /** Cost of the part with a known cost */
  cost: number;
  /** Gain on the part with a known cost */
  gain: number;
  /** Share (0–1) of the sale with no known cost: its gain is left out */
  unknownShare: number;
  slices: SpotSlice[];
}

interface Lot {
  qty: number;
  cost: number | null;
  at: number;
}

const DUST = 1e-12;
const isStable = (symbol: string) => STABLES.has(symbol.toUpperCase());

export function spotSales(input: TaxInput, currency: string, method: SpotMethod): { sales: SpotSale[]; noRate: number } {
  const evs = input.events
    .filter((e) => e.category === "spot" && (e.type === "SPOT_BUY" || e.type === "SPOT_SELL" || e.type === "DEPOSIT" || e.type === "WITHDRAWAL"))
    .sort((a, b) => a.timestamp - b.timestamp || order(a) - order(b));
  const lots = new Map<string, Lot[]>();
  const sales: SpotSale[] = [];
  let noRate = 0;
  const rate = (e: FinancialEvent) => rateOn(input.fx, currency, e.timestamp)?.rate ?? null;

  const pool = (key: string) => lots.get(key) ?? (lots.set(key, []), lots.get(key)!);
  const add = (key: string, qty: number, cost: number | null, at: number) => {
    const l = pool(key);
    if (method === "average" && l.length) {
      // One pool per token: known cost averages in; an unknown-cost arrival makes that part unknown
      const p = l[0];
      if (cost === null || p.cost === null) {
        // keep known and unknown parts apart so the unknown share stays exact
        l.push({ qty, cost, at });
        mergeAverage(l);
        return;
      }
      p.cost += cost;
      p.qty += qty;
      return;
    }
    l.push({ qty, cost, at });
  };
  /** Remove qty; returns slices (FIFO) or one averaged slice. */
  const remove = (key: string, qty: number): { qty: number; cost: number | null; at?: number }[] => {
    const l = pool(key);
    const out: { qty: number; cost: number | null; at?: number }[] = [];
    let left = qty;
    if (method === "average") {
      // known-cost part first in proportion to the pool, unknown part proportionally too
      const total = l.reduce((a, x) => a + x.qty, 0);
      if (total > DUST) {
        const take = Math.min(left, total);
        for (const x of l) {
          const part = (take * x.qty) / total;
          if (part <= DUST) continue;
          const c = x.cost === null ? null : (x.cost * part) / x.qty;
          out.push({ qty: part, cost: c });
          if (x.cost !== null) x.cost -= c as number;
          x.qty -= part;
        }
        left -= take;
        lots.set(key, l.filter((x) => x.qty > DUST));
      }
    } else {
      while (left > DUST && l.length) {
        const lot = l[0];
        const used = Math.min(left, lot.qty);
        const c = lot.cost === null ? null : (lot.cost * used) / lot.qty;
        out.push({ qty: used, cost: c, at: lot.at });
        if (lot.cost !== null) lot.cost -= c as number;
        lot.qty -= used;
        left -= used;
        if (lot.qty <= DUST) l.shift();
      }
    }
    if (left > DUST) out.push({ qty: left, cost: null }); // more sold than ever seen arriving
    return out;
  };

  for (const e of evs) {
    const key = e.market?.id ?? `${e.chain}:${e.asset}`;
    const r = rate(e);
    if (r === null) {
      noRate++;
      continue;
    }
    if (e.type === "SPOT_BUY") add(key, e.quantity, (e.entryValueUsd ?? (e.price ?? 0) * e.quantity) * r, e.timestamp);
    else if (e.type === "DEPOSIT") add(key, e.quantity, isStable(e.asset) ? e.quantity * r : null, e.timestamp);
    else if (e.type === "WITHDRAWAL") remove(key, e.quantity);
    else {
      const proceeds = (e.exitValueUsd ?? 0) * r;
      const parts = remove(key, e.quantity);
      const slices: SpotSlice[] = parts.map((p) => {
        // A stablecoin with no known cost is taken at $1 each
        const cost = p.cost === null && isStable(e.asset) ? p.qty * r : p.cost;
        return { e, qty: p.qty, proceeds: (proceeds * p.qty) / e.quantity, cost, heldMs: p.at !== undefined ? e.timestamp - p.at : undefined };
      });
      if (e.timestamp < input.taxYear.start || e.timestamp >= input.taxYear.end) continue;
      const known = slices.filter((s) => s.cost !== null);
      const unknownQty = slices.filter((s) => s.cost === null).reduce((a, s) => a + s.qty, 0);
      const cost = known.reduce((a, s) => a + (s.cost as number), 0);
      const knownProceeds = known.reduce((a, s) => a + s.proceeds, 0);
      sales.push({ e, proceeds, cost, gain: knownProceeds - cost, unknownShare: e.quantity > 0 ? unknownQty / e.quantity : 0, slices });
    }
  }
  return { sales, noRate };
}

/** Buys before sales at the same instant; moves in before moves out */
function order(e: FinancialEvent) {
  return e.type === "SPOT_BUY" || e.type === "DEPOSIT" ? 0 : 1;
}

/** Average-cost pool: merge known-cost lots into one, keep unknown-cost lots separate. */
function mergeAverage(l: Lot[]) {
  const known = l.filter((x) => x.cost !== null);
  const unknown = l.filter((x) => x.cost === null);
  const k = known.reduce((a, x) => ({ qty: a.qty + x.qty, cost: (a.cost as number) + (x.cost as number), at: Math.min(a.at, x.at) }), { qty: 0, cost: 0 as number | null, at: Infinity });
  const u = unknown.reduce((a, x) => ({ qty: a.qty + x.qty, cost: null, at: Math.min(a.at, x.at) }), { qty: 0, cost: null as number | null, at: Infinity });
  l.length = 0;
  if (k.qty > DUST) l.push(k);
  if (u.qty > DUST) l.push(u);
}

/** Summary helpers for modules */
export function spotSummary(sales: SpotSale[], longAfterMs: number) {
  const slices = sales.flatMap((s) => s.slices.filter((x) => x.cost !== null));
  const isLong = (x: SpotSlice) => x.heldMs !== undefined && x.heldMs > longAfterMs;
  const g = (x: SpotSlice) => x.proceeds - (x.cost as number);
  return {
    count: sales.length,
    net: sales.reduce((a, s) => a + s.gain, 0),
    long: slices.filter(isLong).reduce((a, x) => a + g(x), 0),
    short: slices.filter((x) => !isLong(x)).reduce((a, x) => a + g(x), 0),
    /** Each sale's gain on its own, losses ignored — for regimes with no loss set-off */
    gainsOnly: sales.reduce((a, s) => a + Math.max(0, s.gain), 0),
    proceeds: sales.reduce((a, s) => a + s.proceeds, 0),
    noBasis: sales.filter((s) => s.unknownShare > 1e-9).length,
  };
}

export function spotUncertainties(sum: ReturnType<typeof spotSummary>, method: SpotMethod): string[] {
  if (!sum.count) return [];
  const out = [
    `Spot (DEX swap) gains use ${method === "fifo" ? "first-in, first-out" : "average cost"} and DefiLlama prices at the swap time; gas fees are not deducted.`,
    "Only swaps between tokens with a reliable market price are included; liquidity, lending and staking transactions are not yet.",
  ];
  if (sum.noBasis) out.push(`${sum.noBasis} spot sale(s) included coins with no known purchase cost (received for free or transferred in); that part's gain is left out until you add the cost.`);
  return out;
}
