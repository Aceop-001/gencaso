import { listPages, ONCHAIN_CHAINS, type BsInternal, type BsTransfer, type BsWalletTx } from "../providers/nftOnchain";
import type { DataProvider, ProviderHttp, ProviderResult } from "../providers/types";
import { classify, runSpot, type TxFlows } from "./engine";

/**
 * SpotDataProvider — DEX swaps on Ethereum, Optimism, Base, Arbitrum and Polygon, from the wallet's own
 * token movements (Blockscout, no key) priced with DefiLlama's historical prices (no key).
 * Any DEX or aggregator works, because the DEX is never decoded: see ./engine.ts.
 */

/** Wrapped native tokens count as the native coin (wrapping isn't a trade). */
const WRAPPED: Record<string, string> = {
  ethereum: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
  optimism: "0x4200000000000000000000000000000000000006",
  base: "0x4200000000000000000000000000000000000006",
  arbitrum: "0x82af49447d8a07e3bd95bd0d56f35241523fbab1",
  polygon: "0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270",
};
/** DefiLlama coin ids for each chain's native coin */
const NATIVE_ID: Record<string, string> = { ETH: "coingecko:ethereum", POL: "coingecko:polygon-ecosystem-token" };
const LLAMA = "https://coins.llama.fi/batchHistorical";
const LLAMA_HISTORICAL = "https://coins.llama.fi/prices/historical";
const MAX_PAGES = 40;
/** Reading transfers and pricing each get their own time budget, so slow lists never starve pricing. */
const LIST_BUDGET_MS = 22_000;
const PRICE_BUDGET_MS = 20_000;
const MIN_CONFIDENCE = 0.8;
const HOUR = 3_600_000;

const lc = (s?: string | null) => (s ?? "").toLowerCase();

/** Build each transaction's token movements for this wallet from the three wallet-wide lists. */
export function buildFlows(me: string, chain: string, native: "ETH" | "POL", erc20: BsTransfer[], internals: BsInternal[], own: BsWalletTx[]): TxFlows[] {
  const txs = new Map<string, TxFlows>();
  const at = (hash: string, ts?: string) => {
    let t = txs.get(hash);
    if (!t) txs.set(hash, (t = { chain, hash, timestamp: ts ? Date.parse(ts) : 0, flows: [] }));
    if (!t.timestamp && ts) t.timestamp = Date.parse(ts);
    return t;
  };
  const nativeKey = `${chain}:native`;
  for (const x of erc20) {
    if (x.token.type !== "ERC-20") continue;
    const addr = lc(x.token.address_hash);
    const dec = Number(x.total?.decimals ?? x.token.decimals ?? 18);
    const amt = Number(x.total?.value ?? 0) / 10 ** dec;
    const sign = lc(x.to?.hash) === me ? 1 : lc(x.from.hash) === me ? -1 : 0;
    if (!sign || !amt) continue;
    const isWrapped = WRAPPED[chain] === addr;
    at(x.transaction_hash, x.timestamp).flows.push({ key: isWrapped ? nativeKey : `${chain}:${addr}`, symbol: isWrapped ? native : x.token.symbol || addr.slice(0, 8), amount: sign * amt });
  }
  for (const i of internals) {
    if (i.success === false || i.error || !i.value || i.value === "0") continue;
    const amt = Number(i.value) / 1e18;
    if (lc(i.to?.hash) === me) at(i.transaction_hash, i.timestamp).flows.push({ key: nativeKey, symbol: native, amount: amt });
    if (lc(i.from.hash) === me) at(i.transaction_hash, i.timestamp).flows.push({ key: nativeKey, symbol: native, amount: -amt });
  }
  for (const t of own) {
    if (t.status === "error" || !t.value || t.value === "0") continue;
    const amt = Number(t.value) / 1e18;
    if (lc(t.from.hash) === me) at(t.hash, t.timestamp).flows.push({ key: nativeKey, symbol: native, amount: -amt });
    if (lc(t.to?.hash) === me) at(t.hash, t.timestamp).flows.push({ key: nativeKey, symbol: native, amount: amt });
  }
  return [...txs.values()].filter((t) => t.timestamp > 0);
}

/**
 * Major tokens priced by their canonical DefiLlama id, matched by exact contract address (never by
 * symbol: scam tokens copy names). DefiLlama has gaps for some bridged versions, e.g. WBTC on Arbitrum.
 */
const CANONICAL: Record<string, string> = {
  // WBTC / cbBTC
  "ethereum:0x2260fac5e5542a773aa44fbcfedf7c193bc2c599": "coingecko:wrapped-bitcoin",
  "arbitrum:0x2f2a2543b76a4166549f7aab2e75bef0aefc5b0f": "coingecko:wrapped-bitcoin",
  "optimism:0x68f180fcce6836688e9084f035309e29bf0a2095": "coingecko:wrapped-bitcoin",
  "polygon:0x1bfd67037b42cf73acf2047067bd4f2c47d9bfd6": "coingecko:wrapped-bitcoin",
  "base:0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf": "coingecko:coinbase-wrapped-btc",
  "ethereum:0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf": "coingecko:coinbase-wrapped-btc",
  // USDC (native and bridged)
  "ethereum:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": "coingecko:usd-coin",
  "arbitrum:0xaf88d065e77c8cc2239327c5edb3a432268e5831": "coingecko:usd-coin",
  "arbitrum:0xff970a61a04b1ca14834a43f5de4533ebddb5cc8": "coingecko:usd-coin",
  "optimism:0x0b2c639c533813f4aa9d7837caf62653d097ff85": "coingecko:usd-coin",
  "optimism:0x7f5c764cbc14f9669b88837ca1490cca17c31607": "coingecko:usd-coin",
  "base:0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": "coingecko:usd-coin",
  "base:0xd9aaec86b65d86f6a7b5b1b0c42ffa531710b6ca": "coingecko:usd-coin",
  "polygon:0x3c499c542cef5e3811e1192ce70d8cc03d5c3359": "coingecko:usd-coin",
  "polygon:0x2791bca1f2de4661ed88a30c99a7a9449aa84174": "coingecko:usd-coin",
  // USDT
  "ethereum:0xdac17f958d2ee523a2206206994597c13d831ec7": "coingecko:tether",
  "arbitrum:0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9": "coingecko:tether",
  "optimism:0x94b008aa00579c1307b0ef2c499ad98a8ce58e58": "coingecko:tether",
  "polygon:0xc2132d05d31c914a87c6611c10748aeb04b58e8f": "coingecko:tether",
  // DAI
  "ethereum:0x6b175474e89094c44da98b954eedeac495271d0f": "coingecko:dai",
  "arbitrum:0xda10009cbd5d07dd0cecc66161fc93d7c9000da1": "coingecko:dai",
  "optimism:0xda10009cbd5d07dd0cecc66161fc93d7c9000da1": "coingecko:dai",
  "base:0x50c5725949a6f0c72e6c4a641f24049a917db0cb": "coingecko:dai",
  "polygon:0x8f3cf7ad23cd3cadbd9735aff958023239c6a063": "coingecko:dai",
  // Bridged ETH on Polygon (Polygon's native coin is POL)
  "polygon:0x7ceb23fd6bc0add59e62ac25578270cff1b9f619": "coingecko:ethereum",
};

/** DefiLlama ids for a token key */
const llamaId = (key: string, native: "ETH" | "POL") => {
  const [chain, addr] = key.split(":");
  return addr === "native" ? NATIVE_ID[native] : CANONICAL[key] ?? `${chain}:${addr}`;
};

/** Historical USD prices for (token, hour) pairs, batched. Returns key|hour → price. */
async function fetchPrices(http: ProviderHttp, wanted: Map<string, Set<number>>, nativeOf: (key: string) => "ETH" | "POL", counter: { n: number }, stop: () => boolean) {
  const out = new Map<string, number>();
  const pairs: [string, number][] = [];
  for (const [key, hours] of wanted) for (const h of hours) pairs.push([key, h]);
  for (let i = 0; i < pairs.length; i += 40) {
    if (stop()) break;
    const chunk = pairs.slice(i, i + 40);
    const coins: Record<string, number[]> = {};
    for (const [key, h] of chunk) (coins[llamaId(key, nativeOf(key))] ??= []).push(Math.floor(h / 1000));
    const res = await http.getJson<{ coins: Record<string, { prices: { timestamp: number; price: number; confidence?: number }[] }> }>(
      "defillama",
      `${LLAMA}?coins=${encodeURIComponent(JSON.stringify(coins))}&searchWidth=6h`,
    );
    counter.n++;
    for (const [key, h] of chunk) {
      const ps = res.coins?.[llamaId(key, nativeOf(key))]?.prices ?? [];
      // closest price to the requested hour, with enough confidence
      const best = ps
        .filter((p) => (p.confidence ?? 1) >= MIN_CONFIDENCE)
        .sort((a, b) => Math.abs(a.timestamp * 1000 - h) - Math.abs(b.timestamp * 1000 - h))[0];
      if (best) out.set(`${key}|${h}`, best.price);
    }
  }

  // The batch endpoint sometimes answers only part of a request. Ask again for every missing price,
  // one hour at a time, so the result never depends on which call happened to be short.
  const missing = pairs.filter(([key, h]) => !out.has(`${key}|${h}`));
  const byHour = new Map<number, string[]>();
  for (const [key, h] of missing) byHour.set(h, [...(byHour.get(h) ?? []), key]);
  for (const [h, keys] of byHour) {
    if (stop()) break;
    const ids = [...new Set(keys.map((k) => llamaId(k, nativeOf(k))))];
    const res = await http.getJson<{ coins: Record<string, { price: number; timestamp: number; confidence?: number }> }>(
      "defillama",
      `${LLAMA_HISTORICAL}/${Math.floor(h / 1000)}/${ids.join(",")}?searchWidth=6h`,
    );
    counter.n++;
    for (const k of keys) {
      const p = res.coins?.[llamaId(k, nativeOf(k))];
      if (p && (p.confidence ?? 1) >= MIN_CONFIDENCE) out.set(`${k}|${h}`, p.price);
    }
  }
  return out;
}

export const SpotDataProvider: DataProvider = {
  id: "spot",
  protocol: "spot-dex",
  supports: (kind) => kind === "evm",
  async fetch(address, ctx): Promise<ProviderResult> {
    const me = lc(address);
    const counter = { n: 0 };
    const listDeadline = Date.now() + LIST_BUDGET_MS;
    const stop = () => Date.now() > listDeadline;
    const allTxs: TxFlows[] = [];
    const warnings: string[] = [];
    const failed: string[] = [];
    const capped: string[] = [];
    const nativeByChain = new Map(ONCHAIN_CHAINS.map((c) => [c.chain, c.native]));

    await Promise.all(
      ONCHAIN_CHAINS.map(async ({ chain, host, native }) => {
        const provider = `blockscout-${chain}`;
        const base = `${host}/api/v2/addresses/${address}`;
        try {
          const erc20 = await listPages<BsTransfer>(ctx.http, provider, `${base}/token-transfers?type=ERC-20`, MAX_PAGES, counter, stop);
          if (!erc20.items.length) return;
          const internals = await listPages<BsInternal>(ctx.http, provider, `${base}/internal-transactions`, MAX_PAGES, counter, stop, erc20.oldest);
          const own = await listPages<BsWalletTx>(ctx.http, provider, `${base}/transactions`, MAX_PAGES, counter, stop, erc20.oldest);
          if (!erc20.complete || !internals.complete || !own.complete) capped.push(chain);
          allTxs.push(...buildFlows(me, chain, native, erc20.items, internals.items, own.items));
        } catch {
          failed.push(chain);
        }
      }),
    );

    // Price only what swaps need: every token in a swap, at the swap's hour
    const wanted = new Map<string, Set<number>>();
    for (const t of allTxs) {
      if (classify(t).kind !== "swap") continue;
      const h = Math.round(t.timestamp / HOUR) * HOUR;
      for (const f of t.flows) (wanted.get(f.key) ?? wanted.set(f.key, new Set()).get(f.key)!).add(h);
    }
    const nativeOf = (key: string) => nativeByChain.get(key.split(":")[0]) ?? "ETH";
    let prices = new Map<string, number>();
    try {
      const priceDeadline = Date.now() + PRICE_BUDGET_MS;
      prices = await fetchPrices(ctx.http, wanted, nativeOf, counter, () => Date.now() > priceDeadline);
    } catch (e) {
      warnings.push(`Spot: token prices unavailable (${(e as Error).message}).`);
    }
    const price = (key: string, ms: number) => prices.get(`${key}|${Math.round(ms / HOUR) * HOUR}`) ?? null;
    const { events, skipped, noBasis } = runSpot(me, allTxs, price);

    if (failed.length) warnings.push(`Spot: ${failed.join(", ")} couldn't be read this time; run the analysis again to include it.`);
    if (capped.length) warnings.push(`Spot: older history on ${capped.join(", ")} is beyond what was read; earlier swaps and purchase costs may be missing.`);
    if (skipped.liquidity) warnings.push(`Spot: ${skipped.liquidity} liquidity, lending or staking transaction(s) are not swaps and were left out (support coming).`);
    if (skipped.unpriced + skipped.multi) warnings.push(`Spot: ${skipped.unpriced + skipped.multi} swap(s) involved a token with no reliable market price (vault or receipt tokens, spam, very illiquid tokens) and were left out.`);
    if (skipped.mismatch) warnings.push(`Spot: ${skipped.mismatch} transaction(s) gave and received very different values (deposits, withdrawals or reward claims, not trades) and were left out.`);
    if (noBasis.count) warnings.push(`Spot: ${noBasis.count} sale(s) (≈$${noBasis.proceedsUsd.toFixed(2)}) included tokens with no known purchase cost (received for free or transferred in); that part's gain is not counted.`);

    return {
      events,
      openPositions: [],
      warnings,
      report: {
        provider: "SpotDataProvider",
        protocol: "spot-dex",
        status: events.length ? "ok" : "empty",
        eventCount: events.length,
        requests: counter.n,
        fromCache: false,
        message: events.length ? undefined : "No DEX swaps found on Ethereum, Optimism, Base, Arbitrum or Polygon.",
        limitations: [
          "Gains use FIFO cost basis; gas fees are not included.",
          "Liquidity, lending and staking transactions are not yet included.",
        ],
      },
    };
  },
};
