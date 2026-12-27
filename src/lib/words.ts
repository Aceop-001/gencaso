/**
 * Meaning of a sentence as numbers, from open-source word vectors (minishlab/potion-base-4M, MIT).
 * Each word has a vector, and words used alike point the same way, so "what paperwork do i need"
 * lands near "which documents should i keep". Sentences are compared word by word.
 * Runs in the visitor's browser. Packed by scripts/build-words.mjs.
 */
const DIM = 128;
export interface Words { ids: Map<string, number>; scales: Float32Array; vectors: Int8Array }

export function readWords(list: string, bin: ArrayBuffer): Words {
  const words = list.trim().split("\n").map((w) => w.trim());
  if (bin.byteLength !== words.length * (4 + DIM)) throw new Error("Word vectors don't match the word list");
  return { ids: new Map(words.map((w, i) => [w, i])), scales: new Float32Array(bin, 0, words.length), vectors: new Int8Array(bin, words.length * 4) };
}

/** Glue words say little about which question it is */
const GLUE = new Set("i a an the is it my me on of to in do does did can and for that this if am are was be with so have has got get any some just at by or as we us you your they them what how when which should there their will would like really actually honestly man".split(" "));
/** One coin is as good as another for understanding a question */
const COINS = /^(crypto|cryptocurrency|cryptocurrencies|bitcoin|bitcoins|ethereum|ether|solana|dogecoin|doge|shib|ada|xrp|bnb|coin|coins|token|tokens)$/;
const SLANG: Record<string, string> = { u: "you", ur: "your", r: "are", wat: "what", wats: "what is", whats: "what is", hows: "how is", pls: "please", plz: "please", thx: "thanks", ty: "thanks", tysm: "thanks", gonna: "going to", wanna: "want to", gotta: "have to", dont: "do not", didnt: "did not", cant: "can not", idk: "i do not know", im: "i am", ive: "i have", taxs: "taxes", txn: "transaction", txns: "transactions", tx: "transaction", txs: "transactions", btc: "bitcoin", eth: "ethereum", sol: "solana", nfts: "nft", perps: "perpetual futures", perp: "perpetual futures", lp: "liquidity pool", cex: "exchange", dex: "decentralized exchange", govt: "government", hmrc: "tax office", irs: "tax office", ato: "tax office", rekt: "lost money", rugged: "scam", rugpull: "scam", memecoin: "meme coin", memecoins: "meme coins", shitcoin: "meme coin", shitcoins: "meme coins", hodl: "hold", hodling: "holding", usdt: "stablecoin", usdc: "stablecoin", defi: "decentralized finance", jpegs: "nft", jpeg: "nft", cpa: "accountant", ape: "nft", gotcha: "thanks", taxman: "tax office", bruh: "", bro: "", yo: "hey", lol: "", lmao: "", rn: "now", loan: "borrow", metamask: "wallet", ledger: "wallet", coinbase: "exchange", binance: "exchange", kraken: "exchange", polymarket: "prediction market", uniswap: "liquidity pool swap", aave: "lending", asic: "mining", asics: "mining", grandma: "family inherited", grandpa: "family inherited" };

function pieces(w: Words, word: string): number[] {
  const out: number[] = [];
  for (let from = 0; from < word.length; ) {
    let to = word.length;
    let id: number | undefined;
    for (; to > from; to--) if ((id = w.ids.get((from ? "##" : "") + word.slice(from, to))) !== undefined) break;
    if (id === undefined) return [];
    out.push(id);
    from = to;
  }
  return out;
}

const unit = (v: Float32Array) => { const size = Math.hypot(...v) || 1; return v.map((x) => x / size); };
const closeness = (a: Float32Array, b: Float32Array) => { let s = 0; for (let i = 0; i < DIM; i++) s += a[i] * b[i]; return s; };

interface Phrase { words: { text: string; vector: Float32Array; weight: number }[]; whole: Float32Array }

/** Turns sentences into something comparable. Words found under few topics count for more. */
export class Reader {
  private seen = new Map<string, Float32Array>();
  constructor(private w: Words, private spread: Map<string, number>, private topics: number) {}

  static split(text: string): string[] {
    const raw = text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f'’]/g, "").match(/[a-z0-9]+/g) ?? [];
    return raw.flatMap((x) => (Object.hasOwn(SLANG, x) ? SLANG[x].split(" ").filter(Boolean) : [x])).map((x) => (COINS.test(x) ? "crypto" : x));
  }

  private vector(word: string): Float32Array {
    let v = this.seen.get(word);
    if (!v) {
      v = new Float32Array(DIM);
      for (const id of pieces(this.w, word)) for (let i = 0; i < DIM; i++) v[i] += this.w.vectors[id * DIM + i] * this.w.scales[id];
      this.seen.set(word, v);
    }
    return v;
  }

  read(text: string): Phrase {
    const whole = new Float32Array(DIM);
    const words = Reader.split(text).map((t) => {
      const v = this.vector(t);
      const weight = (GLUE.has(t) ? 0.25 : 1) * Math.log(1 + this.topics / (this.spread.get(t) ?? 1));
      v.forEach((x, i) => (whole[i] += x * weight));
      return { text: t, vector: unit(v), weight };
    });
    return { words, whole: unit(whole) };
  }

  /** 0 to 1: is each word of one matched by something in the other, both ways, and do they agree overall? */
  match(a: Phrase, b: Phrase): number {
    const covered = (from: Phrase, by: Phrase) => {
      let sum = 0;
      let total = 0;
      for (const x of from.words) {
        let best = 0;
        for (const y of by.words) best = Math.max(best, x.text === y.text ? 1 : closeness(x.vector, y.vector));
        sum += x.weight * best * best;
        total += x.weight;
      }
      return total ? sum / total : 0;
    };
    return 0.5 * covered(a, b) + 0.25 * covered(b, a) + 0.25 * Math.max(0, closeness(a.whole, b.whole));
  }
}
export type { Phrase };
