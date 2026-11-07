import { round } from "../engine/positions";
import type { FinancialEvent } from "../engine/schema";

/**
 * Spot engine: DEX swaps rebuilt from a wallet's own token movements, with FIFO cost basis.
 *
 * Works for any DEX or aggregator (Uniswap, Curve, Aerodrome, PancakeSwap, 1inch, …): it never decodes
 * the DEX, it only looks at what left and what arrived in the wallet in each transaction.
 *
 *  - Swap = in one transaction the wallet gave up one or more tokens and received one or more others,
 *    every token has a reliable market price at that moment (DefiLlama), and both sides are worth about
 *    the same (within ${MAX_SIDE_GAP * 100}%). Otherwise it isn't a plain trade (vault deposit, reward claim,
 *    spam) and is skipped and counted, never guessed. Proceeds = value of what was received.
 *  - Stablecoins with no known purchase (e.g. deposited from an exchange) are costed at $1 each.
 *  - Every acquisition opens a lot; every disposal consumes lots first-in-first-out.
 *  - Tokens received without paying (transfers in, airdrops) have no known cost: selling them is flagged,
 *    never given a made-up cost. Tokens sent out without receiving anything (to another wallet, an
 *    exchange, a bridge) leave the lots without realizing anything.
 *  - Wrapping (ETH ↔ WETH) is not a trade. Liquidity-pool, lending and staking receipt tokens are not
 *    swaps either: those transactions are skipped and counted, never guessed.
 */

export interface TokenFlow {
  /** Canonical key, e.g. "ethereum:native" (WETH maps here) or "base:0xabc…" */
  key: string;
  symbol: string;
  /** Signed amount in whole tokens: + received, − sent */
  amount: number;
}

export interface TxFlows {
  chain: string;
  hash: string;
  /** ms */
  timestamp: number;
  flows: TokenFlow[];
}

/** USD price of `key` at `ms`, or null when there is no reliable price. */
export type PriceFn = (key: string, ms: number) => number | null;

export interface SpotSkips {
  liquidity: number;
  unpriced: number;
  multi: number;
  mismatch: number;
}

interface Lot {
  qty: number;
  /** USD cost of the remaining qty; null = unknown (received for free / transferred in) */
  cost: number | null;
  at: number;
}

const DUST = 1e-12;
/** Both sides of a real swap are worth about the same; a bigger gap means it isn't a plain trade. */
export const MAX_SIDE_GAP = 0.5;
/** Dollar stablecoins: an unknown purchase cost is taken as $1 per token. */
export const STABLES = new Set(["USDC", "USDC.E", "USDBC", "USDT", "USDT0", "USDT.E", "DAI", "USDS", "PYUSD", "FDUSD", "TUSD", "USDE", "GHO", "FRAX", "LUSD", "CRVUSD", "RLUSD"]);
const isStable = (symbol: string) => STABLES.has(symbol.toUpperCase());

/** Liquidity-pool, lending and staking receipts: not plain tokens, so their transactions aren't swaps. */
export function isReceiptToken(symbol: string): boolean {
  return (
    /LP\b|-LP|UNI-V[234]|SLP|BPT|-POS$|vAMM|sAMM|^G-UNI|Cake-LP/i.test(symbol) ||
    /^a[A-Z][a-z]{2,}[A-Z]/.test(symbol) || // Aave aTokens, e.g. aEthUSDC, aArbWETH
    /^(variable|stable)Debt/i.test(symbol) ||
    /^c[A-Z]{3,}$/.test(symbol) || // Compound cTokens, e.g. cUSDC
    /^st[A-Z]/.test(symbol) || // staking receipts, e.g. stETH, stMATIC
    /^(w)?eETH$|^rsETH$|^ezETH$|^rETH$|^sfrxETH$|^cbETH$|^wstETH$|^mSOL$|^jitoSOL$/i.test(symbol)
  );
}

type Kind = "swap" | "in" | "out" | "liquidity" | "none";

export function classify(tx: TxFlows): { kind: Kind; outs: TokenFlow[]; ins: TokenFlow[] } {
  const net = new Map<string, TokenFlow>();
  for (const f of tx.flows) {
    const cur = net.get(f.key);
    net.set(f.key, cur ? { ...cur, amount: cur.amount + f.amount } : { ...f });
  }
  const moved = [...net.values()].filter((f) => Math.abs(f.amount) > DUST);
  const outs = moved.filter((f) => f.amount < 0);
  const ins = moved.filter((f) => f.amount > 0);
  if (moved.some((f) => isReceiptToken(f.symbol)) && outs.length && ins.length) return { kind: "liquidity", outs, ins };
  if (outs.length && ins.length) return { kind: "swap", outs, ins };
  if (ins.length) return { kind: "in", outs, ins };
  if (outs.length) return { kind: "out", outs, ins };
  return { kind: "none", outs, ins };
}

/** Run every transaction through FIFO lots; return buy/sell events and what was skipped. */
export function runSpot(account: string, txs: TxFlows[], price: PriceFn): { events: FinancialEvent[]; skipped: SpotSkips; noBasis: { count: number; proceedsUsd: number } } {
  const me = account.toLowerCase();
  const lots = new Map<string, Lot[]>();
  const events: FinancialEvent[] = [];
  const skipped: SpotSkips = { liquidity: 0, unpriced: 0, multi: 0, mismatch: 0 };
  const noBasis = { count: 0, proceedsUsd: 0 };

  const addLot = (key: string, qty: number, cost: number | null, at: number) => {
    const l = lots.get(key) ?? [];
    l.push({ qty, cost, at });
    lots.set(key, l);
  };
  /** Take qty out of the lots FIFO: returns the known cost, the qty with unknown cost, and the oldest lot time */
  const take = (key: string, qty: number) => {
    const l = lots.get(key) ?? [];
    let left = qty;
    let cost = 0;
    let unknownQty = 0;
    let oldest: number | undefined;
    while (left > DUST && l.length) {
      const lot = l[0];
      const used = Math.min(left, lot.qty);
      if (oldest === undefined) oldest = lot.at;
      if (lot.cost === null) unknownQty += used;
      else {
        const part = (lot.cost * used) / lot.qty;
        cost += part;
        lot.cost -= part;
      }
      lot.qty -= used;
      left -= used;
      if (lot.qty <= DUST) l.shift();
    }
    unknownQty += Math.max(0, left); // more sold than ever seen arriving: unknown cost
    return { cost, unknownQty, oldest };
  };

  const sorted = [...txs].sort((a, b) => a.timestamp - b.timestamp || a.hash.localeCompare(b.hash));
  // Tokens that take part in a priced swap at least once; only their free moves are worth recording
  const traded = new Set<string>();
  for (const t of sorted) {
    const c = classify(t);
    if (c.kind === "swap" && [...c.outs, ...c.ins].every((f) => price(f.key, t.timestamp) !== null)) for (const f of [...c.outs, ...c.ins]) traded.add(f.key);
  }
  const move = (tx: TxFlows, f: TokenFlow, dir: "in" | "out") =>
    events.push({
      id: `spot-${tx.chain}-${tx.hash}-${f.key}-${dir}`,
      protocol: "spot-dex",
      chain: tx.chain,
      account: me,
      timestamp: tx.timestamp,
      category: "spot",
      type: dir === "in" ? "DEPOSIT" : "WITHDRAWAL",
      asset: f.symbol,
      market: { id: f.key, name: f.symbol },
      quantity: Math.abs(f.amount),
      realizedPnlUsd: 0,
      feeUsd: 0,
      fundingUsd: 0,
      fiat: { currency: "USD", source: "Token movement, no sale" },
      source: `On-chain transfer · ${tx.chain}`,
      txHash: tx.hash,
      verification: "estimated",
      confidence: 0.9,
      notes: dir === "in" ? "Arrived without a purchase in this history (transfer in or airdrop): no known cost" : "Left the wallet without a sale (transfer out): not a disposal here",
    });

  for (const tx of sorted) {
    const { kind, outs, ins } = classify(tx);
    if (kind === "liquidity") {
      skipped.liquidity++;
      continue;
    }
    if (kind === "in") {
      for (const f of ins) {
        addLot(f.key, f.amount, null, tx.timestamp);
        if (traded.has(f.key)) move(tx, f, "in");
      }
      continue;
    }
    if (kind === "out") {
      for (const f of outs) {
        take(f.key, -f.amount);
        if (traded.has(f.key)) move(tx, f, "out");
      }
      continue;
    }
    if (kind !== "swap") continue;

    const val = (f: TokenFlow) => {
      const p = price(f.key, tx.timestamp);
      return p === null ? null : Math.abs(f.amount) * p;
    };
    const inVals = ins.map(val);
    const outVals = outs.map(val);
    const inKnown = inVals.every((v) => v !== null);
    const outKnown = outVals.every((v) => v !== null);
    if (!inKnown || !outKnown) {
      skipped.unpriced++;
      continue;
    }
    const inTotal = (inVals as number[]).reduce((a, b) => a + b, 0);
    const outTotal = (outVals as number[]).reduce((a, b) => a + b, 0);
    if (Math.abs(inTotal - outTotal) > MAX_SIDE_GAP * Math.max(inTotal, outTotal)) {
      skipped.mismatch++;
      continue;
    }
    const total = inTotal;
    const share = (vals: (number | null)[], i: number, n: number) => {
      const known = vals.every((v) => v !== null);
      const sum = known ? (vals as number[]).reduce((a, b) => a + b, 0) : 0;
      return known && sum > 0 ? (vals[i] as number) / sum : 1 / n;
    };

    outs.forEach((f, i) => {
      const qty = -f.amount;
      const proceeds = total * share(outVals, i, outs.length);
      const taken = take(f.key, qty);
      const stableFill = isStable(f.symbol) ? taken.unknownQty : 0; // $1 each
      const cost = taken.cost + stableFill;
      const unknownQty = taken.unknownQty - stableFill;
      const oldest = taken.oldest;
      const knownQty = qty - unknownQty;
      const proceedsKnown = (proceeds * knownQty) / qty;
      if (unknownQty > DUST) {
        noBasis.count++;
        noBasis.proceedsUsd += proceeds - proceedsKnown;
      }
      events.push({
        id: `spot-${tx.chain}-${tx.hash}-${f.key}-s`,
        protocol: "spot-dex",
        chain: tx.chain,
        account: me,
        timestamp: tx.timestamp,
        category: "spot",
        type: "SPOT_SELL",
        asset: f.symbol,
        market: { id: f.key, name: f.symbol },
        quantity: qty,
        price: round(proceeds / qty, 8),
        entryValueUsd: round(cost, 6),
        exitValueUsd: round(proceeds, 6),
        realizedPnlUsd: round(proceedsKnown - cost, 6),
        feeUsd: 0,
        fundingUsd: 0,
        openedAt: oldest,
        fiat: { currency: "USD", source: "DefiLlama historical prices at the swap time" },
        source: `On-chain swap · ${tx.chain}`,
        txHash: tx.hash,
        verification: unknownQty > DUST ? "missing" : "estimated",
        confidence: 0.9,
        notes: [`Swapped ${round(qty, 8)} ${f.symbol} for ${ins.map((x) => `${round(x.amount, 8)} ${x.symbol}`).join(" + ")}`, unknownQty > DUST ? `${round(unknownQty, 8)} ${f.symbol} had no known purchase cost (received for free or transferred in): that part's gain is not counted` : "", stableFill > DUST ? `${round(stableFill, 6)} ${f.symbol} with no known purchase costed at $1 each (stablecoin)` : ""].filter(Boolean).join(" · "),
      });
    });
    ins.forEach((f, i) => {
      const cost = total * share(inVals, i, ins.length);
      addLot(f.key, f.amount, cost, tx.timestamp);
      events.push({
        id: `spot-${tx.chain}-${tx.hash}-${f.key}-b`,
        protocol: "spot-dex",
        chain: tx.chain,
        account: me,
        timestamp: tx.timestamp,
        category: "spot",
        type: "SPOT_BUY",
        asset: f.symbol,
        market: { id: f.key, name: f.symbol },
        entryValueUsd: round(cost, 6),
        quantity: f.amount,
        price: round(cost / f.amount, 8),
        realizedPnlUsd: 0,
        feeUsd: 0,
        fundingUsd: 0,
        fiat: { currency: "USD", source: "DefiLlama historical prices at the swap time" },
        source: `On-chain swap · ${tx.chain}`,
        txHash: tx.hash,
        verification: "estimated",
        confidence: 0.9,
        notes: `Bought ${round(f.amount, 8)} ${f.symbol} for ${outs.map((x) => `${round(-x.amount, 8)} ${x.symbol}`).join(" + ")}`,
      });
    });
  }
  return { events, skipped, noBasis };
}
