import type { CountryCode } from "./tax";

/** Crypto tax headlines from publishers' own RSS feeds and government sites. Titles and links only. */

export interface NewsItem {
  title: string;
  url: string;
  source: string;
  /** Published by a government */
  official: boolean;
  /** Published (ms) */
  at: number;
  countries: CountryCode[];
}

export interface NewsReply {
  items: NewsItem[];
  /** When the feeds were read (ms) */
  checkedAt: number;
  sources: { name: string; ok: boolean }[];
}

export interface Feed {
  id: string;
  name: string;
  url: string;
  /** Links must point here, so a broken or hijacked feed can't send people elsewhere */
  host: string;
  official?: boolean;
  format: "xml" | "federal-register";
  keep: RegExp;
  /** Turns a document's name into a headline */
  word?: (title: string) => string;
}

const TAX = /\btax(es|ed|ing|able|ation|payers?)?\b|\bIRS\b|\bHMRC\b|\bCGT\b|\bVAT\b|\bTDS\b|\bwithholding\b/i;
const CRYPTO = /crypto|digital asset|virtual (currency|asset)/i;

export const FEEDS: Feed[] = [
  { id: "cointelegraph", name: "Cointelegraph", url: "https://cointelegraph.com/rss/tag/taxes", host: "cointelegraph.com", format: "xml", keep: TAX },
  { id: "bitcoincom", name: "Bitcoin.com News", url: "https://news.bitcoin.com/tag/tax/feed/", host: "news.bitcoin.com", format: "xml", keep: TAX },
  { id: "cryptoslate", name: "CryptoSlate", url: "https://cryptoslate.com/tag/tax/feed/", host: "cryptoslate.com", format: "xml", keep: TAX },
  { id: "unchained", name: "Unchained", url: "https://unchainedcrypto.com/tag/taxes/feed/", host: "unchainedcrypto.com", format: "xml", keep: TAX },
  { id: "bitcoinist", name: "Bitcoinist", url: "https://bitcoinist.com/tag/crypto-tax/feed/", host: "bitcoinist.com", format: "xml", keep: TAX },
  { id: "newsbtc", name: "NewsBTC", url: "https://www.newsbtc.com/tag/crypto-tax/feed/", host: "newsbtc.com", format: "xml", keep: TAX },
  {
    id: "irs", name: "US Federal Register (IRS)", host: "federalregister.gov", official: true, format: "federal-register", keep: CRYPTO,
    url: "https://www.federalregister.gov/api/v1/documents.json?conditions%5Bterm%5D=%22digital+asset%22&conditions%5Bagencies%5D%5B%5D=internal-revenue-service&order=newest&per_page=20&fields%5B%5D=title&fields%5B%5D=html_url&fields%5B%5D=publication_date",
  },
  {
    // The manual's own page changes whenever any of its CRYPTO##### pages does, so those are left out
    id: "hmrc", name: "UK tax office (GOV.UK)", host: "www.gov.uk", official: true, format: "xml", keep: /^(?!CRYPTO\d).*crypto/i, word: (t) => `UK tax office updates its page “${t}”`,
    url: "https://www.gov.uk/search/all.atom?keywords=cryptoassets&organisations%5B%5D=hm-revenue-customs&order=updated-newest",
  },
];

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const codePoint = (n: number) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "");

/** Text of an XML field: CDATA and markup removed, entities decoded, spaces tidied. */
function plain(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]*>/g, "")
    .replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => (hex ? codePoint(parseInt(hex, 16)) : dec ? codePoint(Number(dec)) : (NAMED[name.toLowerCase()] ?? all)))
    .replace(/\s+/g, " ")
    .trim();
}

const field = (xml: string, tag: string) => plain(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(xml)?.[1] ?? "");

/** An https link on the feed's own site without tracking parameters, or undefined. */
function safeLink(raw: string, host: string): string | undefined {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.username || (u.hostname !== host && !u.hostname.endsWith(`.${host}`))) return undefined;
    for (const k of [...u.searchParams.keys()]) if (k.startsWith("utm_")) u.searchParams.delete(k);
    return u.toString();
  } catch {
    return undefined;
  }
}

// Case matters for US ("us" is a word)
const MENTIONS: [CountryCode, RegExp][] = [
  ["IN", /\bIndia(n|ns)?\b/], ["US", /\b(US|USA|IRS|Americans?|America|Illinois)\b|\bU\.S\./], ["GB", /\b(UK|HMRC|Britain|British)\b/], ["DE", /\bGerman(y|s)?\b/],
  ["AU", /\b(Australia|Australians?|Aussies?|ATO)\b/], ["CN", /\b(China|Chinese)\b/], ["FR", /\b(France|French)\b/], ["ID", /\bIndonesian?\b/], ["JP", /\bJapan(ese)?\b/],
  ["MY", /\bMalaysian?\b/], ["NG", /\bNigerian?\b/], ["PK", /\bPakistani?\b/], ["PH", /\b(Philippines?|Filipinos?)\b/], ["RU", /\b(Russian?|Moscow|Putin)\b/],
  ["SG", /\bSingapore\b/], ["ZA", /\bSouth African?\b/], ["KR", /\b(South )?Korean?s?\b/], ["LK", /\bSri Lankan?\b/], ["TR", /\b(Turkey|Turkish|Türkiye)\b/],
  ["AE", /\b(UAE|Dubai|Emirates)\b/], ["UA", /\b(Ukrain(e|ian)|Zelensk+yy?)\b/], ["VN", /\bVietnam(ese)?\b/],
];
export const countriesIn = (title: string): CountryCode[] => MENTIONS.filter(([, re]) => re.test(title)).map(([c]) => c);

export function parseFeed(feed: Feed, body: string, now: number): NewsItem[] {
  const raw =
    feed.format === "federal-register"
      ? ((JSON.parse(body) as { results?: { title?: string; html_url?: string; publication_date?: string }[] }).results ?? []).map((r) => ({ title: plain(r.title ?? ""), link: r.html_url ?? "", date: r.publication_date ?? "" }))
      : [...body.matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/g)].map(([xml]) => ({
          title: field(xml, "title"),
          link: field(xml, "link") || plain(/<link\s[^>]*href="([^"]*)"/.exec(xml)?.[1] ?? ""),
          date: field(xml, "pubDate") || field(xml, "updated"),
        }));
  return raw.flatMap(({ title, link, date }) => {
    const url = safeLink(link, feed.host);
    const at = Date.parse(date);
    // A date in the future is a mistake in the feed, and would pin the item to the top
    if (!url || !title || !Number.isFinite(at) || at > now + 3_600_000 || !feed.keep.test(title)) return [];
    const countries = countriesIn(title);
    const home: CountryCode | undefined = feed.id === "irs" ? "US" : feed.id === "hmrc" ? "GB" : undefined;
    return [{ title: feed.word?.(title) ?? title, url, source: feed.name, official: !!feed.official, at, countries: home && !countries.includes(home) ? [home, ...countries] : countries }];
  });
}

const MAX_AGE_MS = 365 * 86_400_000;
const MAX_ITEMS = 80;

/** Newest first, one entry per link, nothing older than a year. */
export function mergeNews(lists: NewsItem[][], now: number): NewsItem[] {
  const seen = new Set<string>();
  return lists
    .flat()
    .filter((i) => now - i.at < MAX_AGE_MS)
    .sort((a, b) => b.at - a.at)
    .filter((i) => !seen.has(i.url) && seen.add(i.url))
    .slice(0, MAX_ITEMS);
}

export function ago(at: number, now: number): string {
  const min = Math.max(0, Math.round((now - at) / 60_000));
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`;
  return new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
