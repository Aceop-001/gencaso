import { COUNTRY_DOCS } from "./docsCountries";
import { CLOSING_TYPES, tradingContributionUsd, type FinancialEvent, type WalletDataset } from "./engine/schema";
import { walletLabel } from "./engine/combine";
import { summarize } from "./engine/summary";
import { FILING_CHECKED, filingFor, longDay } from "./filing";
import { fmtMoney, fmtSigned } from "./format";
import { levers, taxWithExtra, type Lever } from "./guide";
import { PROTOCOLS } from "./registry";
import { calculateTax, jurisdiction, JURISDICTIONS, taxYearsWithActivity, type CountryCode, type Reference, type TaxProfile, type TaxYear } from "./tax";
import { SEED_WORDS } from "./seedWords";
import { validateAddress } from "./validation";

/**
 * The Gencaso agent: reads a question, then answers it from the wallet's own events and the tax
 * engine, so every number comes from tested code. An AI model may choose the skill (server/chat.ts),
 * but it never writes these answers.
 */

export type Intent = "secret" | "stolen" | "safety" | "tax" | "search" | "deadline" | "compare" | "whatif" | "levers" | "open" | "accuracy" | "rules" | "profit" | "coverage" | "help";

export interface Question {
  intent: Intent;
  /** What to show in the chat: secrets and long hashes never appear in full */
  shown: string;
  addresses: string[];
  country?: CountryCode;
  /** "2025-26", "2025", "last" or "this" */
  year?: string;
  amount?: number;
  /** Which levers were asked about */
  about: Lever["id"][];
  search: Search;
}

interface Search {
  kinds: string[];
  text: string[];
  hash?: string;
  order: "new" | "old" | "loss" | "win" | "fee";
  limit?: number;
  month?: { m: number; y?: number };
  day?: { d: number; m: number; y: number };
}

export interface Reply {
  text: string[];
  facts?: { label: string; value: string }[];
  events?: FinancialEvent[];
  countries?: { code: CountryCode; usd: number }[];
  sources?: Reference[];
  /** Written by the AI model */
  ai?: boolean;
  /** Figures in an AI answer that aren't in our checked notes */
  unchecked?: string[];
  /** Something is needed first: the question is asked again once it's given */
  needs?: "wallet" | "country";
  next?: string[];
}

export interface Context {
  dataset?: WalletDataset;
  country?: CountryCode;
  year?: string;
  profile: TaxProfile;
  now: number;
}

export const COUNTRY_WORDS: [CountryCode, RegExp][] = [
  ["IN", /\bindian?s?\b/i], ["US", /\b(usa|united states|america|american|irs)\b|\bU\.?S\.?(?!\w)/], ["US", /\b(united states|america|american|irs)\b|\bin (the )?us\b|\bus (tax|taxes|rules|law|citizen|resident)\b/i], ["GB", /\b(uk|u\.k\.|united kingdom|britain|british|england|hmrc)\b/i],
  ["DE", /\bgerman(y|s)?\b/i], ["AU", /\baustralian?s?\b/i], ["CN", /\b(china|chinese)\b/i], ["FR", /\b(france|french)\b/i], ["ID", /\bindonesian?\b/i], ["JP", /\bjapan(ese)?\b/i],
  ["MY", /\bmalaysian?\b/i], ["NG", /\bnigerian?\b/i], ["PK", /\bpakistani?\b/i], ["PH", /\b(philippines?|filipino)\b/i], ["RU", /\brussian?\b/i], ["SG", /\bsingapore\b/i],
  ["ZA", /\bsouth african?\b/i], ["KR", /\b(south )?korean?\b/i], ["LK", /\bsri lankan?\b/i], ["TR", /\b(turkey|turkish|türkiye)\b/i], ["AE", /\b(uae|dubai|abu dhabi|emirates)\b/i], ["UA", /\bukrain(e|ian)\b/i], ["VN", /\bvietnam(ese)?\b/i],
];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const KINDS: [string, RegExp][] = [
  ["LIQUIDATION", /\bliquidat/i], ["FUNDING", /\bfunding\b/i], ["nft", /\bnfts?\b/i], ["perp", /\bperps?\b|\bfutures?\b/i], ["prediction", /\bprediction|\bbets?\b|\bpolymarket\b/i],
  ["DEPOSIT", /\bdeposits?\b/i], ["WITHDRAWAL", /\bwithdraw/i], ["REWARD", /\brewards?\b/i], ["losing", /\b(loss(es)?|losing|lost|worst)\b/i], ["winning", /\b(wins?|winning|won|profitable|best|profits?)\b/i],
];
const COINS: Record<string, string> = { bitcoin: "BTC", ethereum: "ETH", ether: "ETH", solana: "SOL", ripple: "XRP", dogecoin: "DOGE" };
const PROTOCOL_WORDS = new Map(PROTOCOLS.filter((p) => p.status === "live").flatMap((p) => [[p.id.toLowerCase(), p.id], [p.name.toLowerCase(), p.id]] as [string, string][]));

/** Twelve words in a row with at most one that isn't a seed word, which allows for a typo. Numbering is ignored. */
export function hasSeedPhrase(text: string) {
  const known = text.toLowerCase().split(/[^a-z]+/).filter(Boolean).map((w) => SEED_WORDS.has(w));
  return known.some((_, i) => i + 12 <= known.length && known.slice(i, i + 12).filter(Boolean).length >= 11);
}

const short = (s: string) => `${s.slice(0, 6)}…${s.slice(-4)}`;

function amountIn(t: string): number | undefined {
  const m = /(?:\$\s*)(\d[\d,]*(?:\.\d+)?)\s*(k|m|thousand|million)?\b|\b(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|million|usd|usdc|dollars?)\b/i.exec(t) ?? /\b()()(\d{1,3}(?:,\d{3})+|\d{5,})()\b/.exec(t);
  if (!m) return undefined;
  const n = Number((m[1] || m[3]).replace(/,/g, ""));
  const unit = (m[2] || m[4] || "").toLowerCase();
  return n * (unit === "k" || unit === "thousand" ? 1e3 : unit === "m" || unit === "million" ? 1e6 : 1);
}

export function understand(raw: string): Question {
  const words = raw.trim().split(/[\s,;?!()"“”]+/).filter(Boolean).map((w) => w.replace(/[.:]$/, ""));
  const hash = words.find((w) => /^(0x)?[0-9a-f]{64}$/i.test(w));
  const addresses = [...new Set(words.filter((w) => w.length >= 32 && w !== hash).map((w) => validateAddress(w)).filter((c) => c.ok).map((c) => c.normalized!))];
  if (/\bdemo\b/i.test(raw) && !addresses.length) addresses.push("demo");
  const search: Search = { kinds: [], text: [], order: "new", hash };
  const base = { addresses, about: [] as Lever["id"][], search };
  if (hasSeedPhrase(raw)) return { ...base, intent: "secret", shown: "[hidden: this looked like a seed phrase]" };

  const shown = words.reduce((s, w) => (w.length >= 32 ? s.replaceAll(w, short(w)) : s), raw.trim());
  // Addresses are gone from here on, so their letters can't be mistaken for words
  const t = words.reduce((s, w) => (w.length >= 32 ? s.replaceAll(w, " ") : s), raw);
  const country = COUNTRY_WORDS.find(([, re]) => re.test(t))?.[0];
  const has = (re: RegExp) => re.test(t);

  const span = /\b(?:FY|TY)?\s?(20\d\d)\s?[-/]\s?(?:20)?(\d\d)\b(?![-/]\d)/i.exec(t);
  const iso = /\b(20\d\d)-(\d\d)-(\d\d)\b/.exec(t);
  const year = iso ? undefined : span && Number(span[2]) === (Number(span[1]) + 1) % 100 ? `${span[1]}-${span[2]}` : /\blast (tax |financial )?year\b/i.test(t) ? "last" : /\bthis (tax |financial )?year\b/i.test(t) ? "this" : /\b(?:FY|TY)?(20[12]\d)\b/i.exec(t)?.[1];
  const dm = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? ${MONTH},? (20\\d\\d)\\b`, "i").exec(t) ?? undefined;
  const mon = new RegExp(`\\b${MONTH}\\b(?:,? (20\\d\\d))?`, "i").exec(t);
  if (iso) search.day = { y: Number(iso[1]), m: Number(iso[2]) - 1, d: Number(iso[3]) };
  else if (dm) search.day = { d: Number(dm[1]), m: MONTHS.indexOf(dm[2].slice(0, 3).toLowerCase()), y: Number(dm[3]) };
  // "may" is also a verb: only a month after in/of/for/since or with a year
  else if (mon && (mon[1].toLowerCase() !== "may" || mon[2] || /\b(in|of|for|during) may\b/i.test(t))) search.month = { m: MONTHS.indexOf(mon[1].slice(0, 3).toLowerCase()), y: mon[2] ? Number(mon[2]) : undefined };

  search.kinds = KINDS.filter(([, re]) => has(re)).map(([k]) => k);
  const count = /\b(?:top|last|first|latest|biggest|largest|worst|best) (\d{1,3})\b|\b(\d{1,3}) (?:top|last|first|latest|biggest|largest|worst|best|most)\b/i.exec(t);
  search.limit = Number(count?.[1] ?? count?.[2]) || undefined;
  search.order = has(/\b(worst|biggest loss|largest loss|biggest los)/i) || (has(/\b(biggest|largest|top)\b/i) && search.kinds.includes("losing")) ? "loss"
    : has(/\b(biggest|largest|highest|top)\b.*\bfees?\b/i) ? "fee"
      : has(/\b(best|biggest|largest|top)\b/i) ? "win" : has(/\b(first|oldest|earliest)\b/i) ? "old" : "new";
  search.text = [
    ...[...raw.matchAll(/["“]([^"”]{2,80})["”]/g)].map((m) => m[1]),
    ...words.flatMap((w) => (COINS[w.toLowerCase()] ? [COINS[w.toLowerCase()]] : /^[A-Z][A-Z0-9]{1,9}$/.test(w) && !/^(NFTS?|TAX|FY|TY|US|USA|UK|UAE|IRS|HMRC|USD|PNL|DEX|CSV|ITR|MY|ALL|I)$/.test(w) ? [w] : [])),
    ...[...PROTOCOL_WORDS].filter(([name]) => new RegExp(`\\b${name.replace(/[^a-z0-9 ]/g, ".")}\\b`, "i").test(t)).map(([, id]) => `protocol:${id}`),
  ].filter((x, i, a) => a.indexOf(x) === i);

  const about: Lever["id"][] = [];
  if (has(/\blos(s|ses|ing)\b/i)) about.push("losses");
  if (has(/\b(fees?|funding|costs?|expenses?)\b/i)) about.push("costs");
  if (has(/\b(business|professional|trader status|individual)\b/i)) about.push("status");
  if (has(/\b(hold|held|holding|long.term|over a year)\b/i)) about.push("hold");

  const amount = amountIn(t);
  const listing = has(/\b(show|find|list|search|see|get|give|which|what|biggest|largest|worst|best|top|last|latest|first|all|look up|any)\b/i);
  const thing = search.kinds.length > 0 || has(/\b(trades?|transactions?|tx|txs|sales?|sold|bought|positions?|history|activity|events?)\b/i);
  const intent: Intent =
    has(/\bhow do you work\b|\bwhat can you do\b|\bwho are you\b/i) ? "help" : has(/\bwhat can you read\b/i) ? "coverage"
    : has(/\b(private key|seed phrase|secret phrase|recovery phrase|is (it|this|gencaso) safe|do you (store|save|keep)|privacy)\b/i) ? "safety"
      : has(/\b(hacked|stolen|scam|scammed|scammer|drained|phish|rug ?pull|exploit)/i) ? "stolen"
        : has(/\b(deadline|due|last date|file by|when (do|should|must|can|is|are).*(file|filing|pay|return|tax))\b/i) ? "deadline"
          : has(/\b(compare|cheapest|lowest|highest tax|which countr(y|ies)|(every|all|other|each) countr(y|ies))\b/i) ? "compare"
            : amount !== undefined && has(/\b(if|would|another|more|next)\b/i) ? "whatif"
              : about.length && has(/\b(deduct|deductible|count|offset|set.?off|reduce|lower|claim|save|status|matter|difference|treated|taxed as|as a business)/i) ? "levers"
                : has(/\bopen position|\bpositions? (are )?(still )?open\b|\bunreali[sz]ed\b/i) ? "open"
                  : has(/\b(accurate|accuracy|missing|wrong|incorrect|incomplete|gaps?|complete|trust|verify|error|mistake|sure)\b/i) ? "accuracy"
                    : has(/\b(stak(e|ing)|lend(ing)?|airdrops?|liquidity|yield|farming|spot|swaps?|mining|supported?|support|protocols?|exchanges?|chains?)\b/i) && !(listing && has(/\b(trades?|transactions?)\b/i)) ? "coverage"
                      : hash || (listing && thing && !has(/\bhow much tax\b|\btax (do|did|will) i\b|\bmy tax\b|\bowe\b/i)) || (search.text.length > 0 && thing) ? "search"
                        : has(/\b(rules?|rates?|law|legal|how (is|are|does|do)|taxable|taxed)\b/i) && !has(/\b(my|i|this wallet)\b/i) && !addresses.length ? "rules"
                          : has(/\b(tax|taxes|taxation|owe|pay|estimate|calculate)\b/i) ? "tax"
                            : has(/\b(profits?|pnl|p&l|made|make|lost|earn(ed)?|summary|perform|result|overview)\b/i) ? "profit"
                              : addresses.length ? "tax" : "help";
  return { ...base, intent, shown, country, year, amount, about };
}

const NEEDS_WALLET: ReadonlySet<Intent> = new Set(["tax", "search", "compare", "whatif", "levers", "open", "accuracy", "profit"]);
const NEEDS_COUNTRY: ReadonlySet<Intent> = new Set(["tax", "whatif", "levers", "deadline", "rules"]);
const usd = (n: number) => fmtMoney(n, "USD", "en-US", Math.abs(n) >= 1000 ? 0 : 2);
const DAY = 86_400_000;

function pickYear(years: TaxYear[], want: string | undefined, now: number): TaxYear | undefined {
  if (want === "this") return years.find((y) => now >= y.start && now < y.end);
  if (want === "last") return years.find((y) => y.end <= now && now - y.end < 366 * DAY);
  if (want) return years.find((y) => y.id.replace(/\D/g, "").startsWith(want.replace(/\D/g, "")) || y.id.replace(/^\D+/, "").replace("/", "-") === want);
  return years.find((y) => y.end <= now) ?? years[0];
}

/** How complete the wallet's data is, in one line, or nothing when there's nothing to say. */
function caveat(ds: WalletDataset): string[] {
  const down = ds.providers.filter((p) => p.status === "error").map((p) => p.provider);
  if (down.length) return [`${down.join(", ")} didn't answer, so trades there are missing from this.`];
  return ds.dataWarnings.length ? [`There ${ds.dataWarnings.length === 1 ? "is 1 data note" : `are ${ds.dataWarnings.length} data notes`} for this wallet. Ask "What is missing?" to see ${ds.dataWarnings.length === 1 ? "it" : "them"}.`] : [];
}

function find(ds: WalletDataset, q: Question): { events: FinancialEvent[]; scope: string } {
  const s = q.search;
  let from = -Infinity;
  let to = Infinity;
  let scope = "";
  const last = ds.events.at(-1)?.timestamp ?? ds.fetchedAt;
  if (s.day) {
    from = Date.UTC(s.day.y, s.day.m, s.day.d);
    to = from + DAY;
    scope = ` on ${longDay(new Date(from).toISOString().slice(0, 10))}`;
  } else if (s.month) {
    const l = new Date(last);
    // No year given: the latest such month in the data
    const y = s.month.y ?? (s.month.m <= l.getUTCMonth() ? l.getUTCFullYear() : l.getUTCFullYear() - 1);
    from = Date.UTC(y, s.month.m, 1);
    to = Date.UTC(y, s.month.m + 1, 1);
    scope = ` in ${new Date(from).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}`;
  } else if (q.year) {
    const span = /^(20\d\d)-/.exec(q.year);
    const j = q.country && jurisdiction(q.country);
    const y = span && j ? pickYear(taxYearsWithActivity(j, ds), q.year, ds.fetchedAt) : undefined;
    const n = q.year === "this" ? new Date(ds.fetchedAt).getUTCFullYear() : q.year === "last" ? new Date(ds.fetchedAt).getUTCFullYear() - 1 : Number(q.year.slice(0, 4));
    [from, to] = y ? [y.start, y.end] : [Date.UTC(n, 0, 1), Date.UTC(n + 1, 0, 1)];
    scope = ` in ${y ? y.id : n}`;
  }
  const kinds = (want: string[]) => s.kinds.filter((k) => want.includes(k));
  const cats = kinds(["perp", "prediction", "nft"]);
  const types = kinds(["LIQUIDATION", "FUNDING", "DEPOSIT", "WITHDRAWAL", "REWARD"]);
  const signs = kinds(["losing", "winning"]);
  const protocols = s.text.filter((x) => x.startsWith("protocol:")).map((x) => x.slice(9));
  const names = s.text.filter((x) => !x.startsWith("protocol:")).map((x) => x.toLowerCase());
  const hash = s.hash?.toLowerCase().replace(/^0x/, "");
  const events = ds.events.filter((e) =>
    e.timestamp >= from && e.timestamp < to &&
    (!hash || e.txHash?.toLowerCase().replace(/^0x/, "") === hash) &&
    (!cats.length || cats.includes(e.category)) &&
    (!types.length || types.includes(e.type)) &&
    (!protocols.length || protocols.includes(e.protocol)) &&
    (!names.length || names.some((n) => e.asset.toLowerCase() === n || e.asset.toLowerCase().split(/[-/_: ]/).includes(n) || (n.length > 2 && e.market?.name.toLowerCase().includes(n)))) &&
    (!signs.length || signs.length === 2 || types.length > 0 || (CLOSING_TYPES.has(e.type) && (signs[0] === "losing" ? e.realizedPnlUsd < 0 : e.realizedPnlUsd > 0))) &&
    // "Biggest" is about results, so opening trades don't belong
    (s.order === "new" || s.order === "old" || (s.order === "fee" ? e.feeUsd > 0 : tradingContributionUsd(e) !== 0)),
  );
  const by = { new: (e: FinancialEvent) => -e.timestamp, old: (e: FinancialEvent) => e.timestamp, loss: tradingContributionUsd, win: (e: FinancialEvent) => -tradingContributionUsd(e), fee: (e: FinancialEvent) => -e.feeUsd }[s.order];
  events.sort((a, b) => by(a) - by(b));
  return { events: s.limit ? events.slice(0, s.limit) : events, scope };
}

export function answer(q: Question, ctx: Context): Reply {
  const { dataset: ds, now } = ctx;
  const country = q.country ?? ctx.country;
  const wantYear = q.year ?? ctx.year;

  switch (q.intent) {
    case "secret":
      return { text: ["That looked like a seed phrase. I didn't show it, send it or save it, and I never need one.", "Treat it as exposed if you've typed it into any website. Move your funds to a new wallet with a new phrase. For tax, your public address is all I need."] };
    case "safety":
      return { text: ["I only need a public address. Never type a private key or seed phrase here or anywhere else.", "To read a wallet, its address goes to our server and to the protocols you traded on. We don't use accounts or tracking.", "When AI answers are on, this chat goes to an AI model through our server, with wallet addresses shortened first and nothing that looks like a seed phrase. Turn AI off under the message box and questions stay in your browser."], next: ["What can you read?", "How do you work?"] };
    case "stolen":
      return {
        text: [
          "I'm sorry. First, stop the loss: move what's left to a new wallet with a new seed phrase, and cancel token approvals on the old one.",
          "Then collect proof: the transaction links, the thief's address, screenshots and dates. Report it to your police or cybercrime office, and to any exchange the funds reached.",
          "Whether stolen crypto lowers your tax depends on the country, and some allow nothing. Gencaso doesn't count thefts, so tell your accountant. Ignore anyone who offers to recover funds for a fee: that is usually a second scam.",
        ],
        next: ds ? ["Show my withdrawals"] : undefined,
      };
    case "coverage": {
      const live = PROTOCOLS.filter((p) => p.status === "live").map((p) => p.name);
      return { text: [`I can read ${live.slice(0, -1).join(", ")} and ${live.at(-1)}. For exchanges, upload your trade file in the exchange mode on the homepage.`, "I can't read staking, lending, liquidity pools, airdrops or token swaps yet. If you have those, add them to your tax separately."], next: ["How do you work?"] };
    }
    case "help":
      return { text: ["I can read a wallet, find its trades, work out the tax, explain why it's that much and tell you when to file.", "I match your words to things I know how to do, so short, plain questions work best. For anything I can't answer, ask an accountant."], next: ds ? ["How much tax do I owe?", "Show my 5 biggest losses", "Do my losses count?", "What is missing?"] : ["Use the demo wallet", "How is crypto taxed in India?", "When do I file in the UK?"] };
  }

  if (NEEDS_WALLET.has(q.intent) && !ds) return { needs: "wallet", text: q.search.hash ? ["Which wallet is that transaction in? Paste its public address.", "If that was a private key and not a transaction, treat it as exposed and move your funds. I didn't send or save it."] : ["Which wallet? Paste its public address, or several."], next: ["Use the demo wallet"] };
  if (NEEDS_COUNTRY.has(q.intent) && !country) return { needs: "country", text: ["Which country's tax rules should I use?"], next: ["India", "United States", "United Kingdom", "Germany", "Japan"] };

  if (q.intent === "search" && ds) {
    const { events, scope } = find(ds, q);
    if (!events.length)
      return { text: [q.search.hash ? "I can't find that transaction in this wallet. If it was a private key, treat it as exposed and move your funds: I didn't send or save it." : `Nothing in ${walletLabel(ds)} matches that${scope}.`, ...caveat(ds)], next: ["Show my latest trades", "What is missing?"] };
    const net = events.reduce((a, e) => a + tradingContributionUsd(e), 0);
    return { events, text: [`${events.length.toLocaleString()} ${events.length === 1 ? "match" : "matches"}${scope}, with a net result of ${fmtSigned(net)} after fees.`, ...caveat(ds)] };
  }

  if (q.intent === "accuracy" && ds) {
    const read = ds.providers.filter((p) => p.status === "ok" || p.status === "empty");
    const down = ds.providers.filter((p) => p.status === "error");
    const checked = ds.events.filter((e) => e.verification === "verified").length;
    return {
      text: [
        ds.isDemo ? "This is the demo wallet: its trades are made up." : `${checked.toLocaleString()} of ${ds.events.length.toLocaleString()} events came straight from the protocol. The rest are worked out from partial data or are missing something, and are marked that way.`,
        down.length ? `${down.map((p) => p.provider).join(", ")} didn't answer. Try again later, because trades there are missing.` : read.length === 1 ? "The one source I read answered." : `All ${read.length} sources answered.`,
        ...(ds.dataWarnings.length ? ds.dataWarnings.slice(0, 8) : ["I found no gaps in what I read."]),
        "I can't see trades on exchanges, in wallets you haven't given me, or on protocols I don't support. It's an estimate, so have an accountant confirm it.",
      ],
      next: ["What can you read?", "Show my latest trades"],
    };
  }

  if (q.intent === "deadline" && country) {
    const j = jurisdiction(country);
    const last = j.taxYearOf(j.taxYearOf(now).start - DAY);
    const all = [last, j.taxYearOf(now), ...(ds ? taxYearsWithActivity(j, ds) : [])];
    const y = (wantYear && pickYear(all, wantYear, now)) || last;
    const f = filingFor(country, y, ctx.profile.traderType);
    return {
      text: [`${j.name}, tax year ${y.id}:`, `${f.note ? `${f.note} ` : ""}Dates can move for weekends or extensions. I last checked them on ${FILING_CHECKED}.`],
      facts: f.dues.map((d) => ({ label: d.what, value: d.date ? `${longDay(d.date)}${Date.parse(d.date) + DAY < now ? " (passed)" : ""}` : "No fixed date" })),
      sources: f.source ? [f.source] : undefined,
      next: ds ? ["How much tax do I owe?"] : [`How is crypto taxed in ${j.name}?`],
    };
  }

  if (q.intent === "rules" && country) {
    const j = jurisdiction(country);
    const d = COUNTRY_DOCS[country];
    return {
      text: [`How ${j.name} taxes an individual, as Gencaso applies it:`, `Legal basis: ${d.basis}. Business traders can be taxed differently.`],
      facts: [{ label: "Perps", value: d.perps }, { label: "Prediction markets", value: d.prediction }, { label: "NFTs", value: d.nfts }],
      next: [`When do I file in ${j.name}?`, ...(ds ? ["How much tax do I owe?"] : ["Use the demo wallet"])],
    };
  }

  if (q.intent === "compare" && ds) {
    const now0 = ds.fetchedAt;
    const countries = JURISDICTIONS.flatMap((j) => {
      const y = pickYear(taxYearsWithActivity(j, ds), wantYear, now0);
      const t = y && calculateTax(ds, j.code, y, { traderType: ctx.profile.traderType, otherIncomeLocal: 0 }).taxUsd;
      return typeof t === "number" ? [{ code: j.code, usd: t }] : [];
    }).sort((a, b) => a.usd - b.usd);
    return { countries, text: ["The same trades under each country's rules, with no other income:", "Tax years start on different dates, so the trades counted differ a little. You owe tax where you are resident, not where it's lowest."], next: ["How much tax do I owe?"] };
  }

  if (!ds) return answer({ ...q, intent: "help" }, ctx);

  if (q.intent === "open") {
    const open = ds.openPositions;
    if (!open.length) return { text: ["I found no open positions in this wallet.", ...caveat(ds)] };
    const known = open.filter((p) => p.unrealizedPnlUsd !== undefined);
    return { text: [`${open.length} open ${open.length === 1 ? "position" : "positions"}${known.length ? `, together at ${fmtSigned(known.reduce((a, p) => a + p.unrealizedPnlUsd!, 0))}` : ""}. They aren't taxed until they close.`], facts: open.slice(0, 12).map((p) => ({ label: p.market?.name ?? p.asset, value: p.unrealizedPnlUsd !== undefined ? fmtSigned(p.unrealizedPnlUsd) : "No current price" })) };
  }

  // Everything below is about one tax year. Without a country, profit uses all the data.
  const j = country && jurisdiction(country);
  const years = j ? taxYearsWithActivity(j, ds) : [];
  const y = pickYear(years, wantYear, ds.fetchedAt);
  if (j && !y) return { text: [years.length ? `This wallet has no taxable activity in that year. I can see ${years.map((x) => x.id).join(", ")}.` : "I found no taxable trades in this wallet, so there's no tax to work out.", ...caveat(ds)], next: years.length ? [`How much tax in ${years[0].id}?`] : undefined };

  if (q.intent === "profit") {
    const s = summarize(y ? ds.events.filter((e) => e.timestamp >= y.start && e.timestamp < y.end) : ds.events);
    return {
      text: [`Net trading result for ${walletLabel(ds)}${y ? ` in ${y.id}` : ", all years"}: ${fmtSigned(s.netTradingResult)}, before tax.`, ...caveat(ds)],
      facts: [{ label: "Profitable trades", value: fmtSigned(s.realizedProfit) }, { label: "Losing trades", value: fmtSigned(-s.realizedLoss) }, { label: "Funding", value: fmtSigned(s.netFunding) }, { label: "Fees", value: fmtSigned(-s.fees) }, ...(s.rewards ? [{ label: "Rewards", value: fmtSigned(s.rewards) }] : [])],
      next: ["How much tax do I owe?", "Show my 5 best trades"],
    };
  }
  if (!j || !y) return answer({ ...q, intent: "help" }, ctx);
  const r = calculateTax(ds, j.code, y, ctx.profile);
  if (r.taxUsd === null) return { text: [`I have no exchange rate for ${j.currency} right now, so I can't work this out in dollars. Read the wallet again in a minute.`] };

  if (q.intent === "whatif") {
    const pnl = (q.amount ?? 0) * (/\b(lose|lost|losing|loss)\b/i.test(q.shown) ? -1 : 1);
    const t = taxWithExtra(ds, j.code, y, ctx.profile, pnl) ?? r.taxUsd;
    const diff = t - r.taxUsd;
    return {
      text: [`If another perp trade had ${pnl < 0 ? "lost" : "made"} ${usd(Math.abs(pnl))} in ${y.id}, your ${j.name} tax would be ${usd(t)}. ${Math.abs(diff) < 0.5 ? "That's the same as now." : `That's ${usd(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than now.`}`],
      next: ["Do my losses count?", "Compare every country"],
    };
  }
  if (q.intent === "levers") {
    const rows = levers(ds, j.code, j.name, y, ctx.profile).filter((l) => q.about.includes(l.id));
    if (!rows.length) return { text: [`There's nothing like that in ${y.id} for this wallet, so it doesn't change your tax.`] };
    return {
      text: [`In ${j.name} for ${y.id}, using your own trades:`, ...rows.map((l) => `${l.title}: ${Math.abs(l.effect) < 0.5 ? "no change" : `${usd(Math.abs(l.effect))} ${l.effect > 0 ? "more" : "less"} tax`}. ${l.body}`)],
      sources: r.references.slice(0, 2),
      next: ["How much tax do I owe?", "Show my 5 biggest losses"],
    };
  }

  const lines = r.lines.filter((l) => l.baseLocal || l.taxLocal);
  return {
    text: [
      `Estimated tax in ${j.name} for ${walletLabel(ds)}, ${y.id}: ${usd(r.taxUsd)}${j.currency !== "USD" ? `, or ${fmtMoney(r.taxLocal, j.currency, j.locale, 0)}` : ""}.`,
      `From ${r.eventsInYear.toLocaleString()} events, taxed as ${ctx.profile.traderType === "business" ? "a business" : "an individual"} with ${ctx.profile.otherIncomeLocal ? `${fmtMoney(ctx.profile.otherIncomeLocal, j.currency, j.locale, 0)} of` : "no"} other income.${y.end > ds.fetchedAt ? " The year isn't over yet." : ""}`,
      ...(r.unsupportedYear ? [`I have no verified rules for ${y.id}, so I used the nearest year's.`] : []),
      ...(r.provisional ? [`Provisional: ${r.provisional}`] : []),
      ...caveat(ds),
    ],
    facts: lines.map((l) => ({ label: l.label, value: fmtMoney(l.taxLocal, j.currency, j.locale, 0) })),
    sources: r.references.slice(0, 3),
    next: ["Do my losses and fees count?", "Show my 5 biggest losses", "When do I file?", "What is missing?"],
  };
}
