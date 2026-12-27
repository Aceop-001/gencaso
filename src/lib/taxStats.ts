import type { CountryCode } from "./tax";

/**
 * What governments have published about crypto tax: money and people. Only figures from an official
 * source (or press quoting one directly) are listed, each with its link. Nothing here is modelled.
 * The figures measure different things, so `kind` and `counts` say exactly what each one is.
 * Checked on CHECKED; a country with nothing found says so instead of showing an estimate.
 */
export const CHECKED = "27 December 2026";

export interface Source { title: string; url: string }

/** Local units per US dollar: the average over the period each figure covers (ECB daily rates; RUB from currency-api). */
const PER_USD = { INR: 84.543, IDR: 16_477, JPY: 154.36, GBP: 0.7834, EUR2024: 0.9241, EUR2025: 0.887, RUB: 83.57 };

export interface Money {
  code: CountryCode;
  /** collected = tax paid in; audits = extra tax and penalties billed after audits */
  kind: "collected" | "audits";
  usd: number;
  local: string;
  what: string;
}

/** Tax money, largest first. */
export const TAX_MONEY: Money[] = ([
  { code: "IN", kind: "collected", usd: 5_855.1e6 / PER_USD.INR, local: "₹585.51 crore", what: "Income tax on crypto profits, assessment year 2025-26" },
  { code: "ID", kind: "collected", usd: 796.73e9 / PER_USD.IDR, local: "Rp 796.73 billion", what: "Tax on crypto trades, 2025" },
  { code: "RU", kind: "collected", usd: 567e6 / PER_USD.RUB, local: "₽567 million", what: "Tax on crypto mining only, 2025 (tax service estimate)" },
  { code: "FR", kind: "audits", usd: 51.81e6 / PER_USD.EUR2025, local: "€51.81 million", what: "Tax and penalties from 54 audits, 2025" },
  { code: "JP", kind: "audits", usd: 4.4e9 / PER_USD.JPY, local: "¥4.4 billion", what: "Extra tax and penalties from 547 audits, July 2025 to June 2026" },
] satisfies Money[]).sort((a, b) => b.usd - a.usd);

export interface People {
  code: CountryCode;
  count: number;
  shown: string;
  /** What these people did, exactly as the source counts them */
  counts: string;
}

/** People, largest first. */
export const TAX_PEOPLE: People[] = [
  { code: "US", count: 2_700_000, shown: "2.7 million", counts: "ticked Yes to the digital asset question on their 2022 tax return. Yes doesn't always mean tax was due." },
  { code: "IN", count: 691_000, shown: "691,000", counts: "reported crypto trades on their return for assessment year 2025-26." },
  { code: "FR", count: 23_984, shown: "23,984", counts: "households declared a taxable crypto gain for 2024." },
  { code: "GB", count: 17_600, shown: "17,600", counts: "people had crypto sales liable to Capital Gains Tax in 2024-25." },
];

export interface Trend {
  code: CountryCode;
  title: string;
  unit: string;
  bars: { label: string; value: number; shown: string; partial?: boolean }[];
}

export const TRENDS: Trend[] = [
  {
    code: "IN",
    title: "India's crypto tax doubled in two years",
    unit: "Income tax on crypto, ₹ crore, by assessment year",
    bars: [
      { label: "2023-24", value: 274.22, shown: "274" },
      { label: "2025-26", value: 585.51, shown: "586" },
    ],
  },
  {
    code: "ID",
    title: "Indonesia's peaked in 2025, then fell by about half",
    unit: "Crypto tax collected, Rp billion. 2026 runs to November; the same months of 2025 brought in 720",
    bars: [
      { label: "2022", value: 246.54, shown: "247" },
      { label: "2023", value: 220.89, shown: "221" },
      { label: "2024", value: 620.38, shown: "620" },
      { label: "2025", value: 796.73, shown: "797" },
      { label: "2026", value: 378.62, shown: "379", partial: true },
    ],
  },
  {
    code: "FR",
    title: "France has three times as many people declaring",
    unit: "Households declaring a crypto gain, by income year",
    bars: [
      { label: "2023", value: 7_700, shown: "7,700" },
      { label: "2024", value: 23_984, shown: "23,984" },
    ],
  },
];

export type Status = "published" | "uncounted" | "unknown" | "untaxed";

export const STATUS_TEXT: Record<Status, { title: string; body: string }> = {
  published: { title: "Publish real figures", body: "The tax office or parliament has put numbers on record." },
  uncounted: { title: "Say they can't count it", body: "Crypto is taxed, but the government told parliament it has no figure." },
  unknown: { title: "No official figure found", body: "Crypto can be taxed here, but we found no published total for money or people." },
  untaxed: { title: "Don't tax private traders today", body: "Nothing to collect from ordinary trading, so there is nothing to count." },
};

export interface CountryStat {
  status: Status;
  facts: string[];
  sources: Source[];
}

const none = (fact: string): CountryStat => ({ status: "unknown", facts: [fact], sources: [] });

export const COUNTRY_STATS: Record<CountryCode, CountryStat> = {
  IN: {
    status: "published",
    facts: [
      "Income tax on crypto: ₹585.51 crore in assessment year 2025-26, up from ₹274.22 crore in 2023-24.",
      "People reporting crypto: 691,000, up from 174,000.",
      "Another ₹513.31 crore was withheld through the 1% deduction on trades. It counts towards the final tax bill, so don't add the two.",
    ],
    sources: [
      { title: "Finance Ministry figures given to a parliamentary panel, December 2026 (CoinReporter)", url: "https://www.coinreporter.io/2026/12/india-parliamentary-panel-review-30-percent-crypto-tax-1-percent-tds/" },
      { title: "Same figures, Lapaas Voice", url: "https://lapaasvoice.com/vda-filers-in-income-tax-returns-nearly-quadruple-to-6-91-lakh-in-fy26" },
    ],
  },
  US: {
    status: "published",
    facts: [
      "2.7 million taxpayers answered Yes to the digital asset question for 2022. For 2019 to 2022 together it was nearly 12.6 million.",
      "No total for crypto tax paid is published.",
    ],
    sources: [{ title: "Treasury Inspector General for Tax Administration, report 2024-300-030", url: "https://www.tigta.gov/reports/audit/virtual-currency-tax-compliance-enforcement-can-be-improved" }],
  },
  GB: {
    status: "published",
    facts: [
      "17,600 people declared £1.38 billion of taxable crypto gains for 2024-25. 240 of them made £717 million of it.",
      "Those are gains, not tax. The tax paid on them isn't published separately.",
    ],
    sources: [{ title: "HM Revenue & Customs, August 2026", url: "https://www.gov.uk/government/news/240-crypto-millionaires-revealed-in-new-government-data" }],
  },
  FR: {
    status: "published",
    facts: [
      "23,984 households declared €368 million of crypto gains for 2024.",
      "54 audits in 2025 led to €51.81 million of tax and penalties, up from €7.96 million in 2024.",
      "The tax paid on declared gains isn't published.",
    ],
    sources: [
      { title: "National Assembly report on the 2027 budget", url: "https://www.assemblee-nationale.fr/dyn/opendata/RAPPANR5L17B3291-tIII-a25.html" },
      { title: "2023 comparison, Journal du Coin", url: "https://journalducoin.com/actualites/crypto-impots-milliards-viseur-fisc/" },
    ],
  },
  ID: {
    status: "published",
    facts: [
      "Rp 796.73 billion collected in 2025, and Rp 378.62 billion from January to November 2026.",
      "Rp 2.26 trillion since the tax began in 2022.",
      "The number of people paying isn't published: platforms collect the tax on each trade.",
    ],
    sources: [
      { title: "Tax office figures by year, PajakOnline", url: "https://www.pajakonline.com/setoran-pajak-kripto-capai-rp2-26-triliun/" },
      { title: "Tax office press release SP-30/2026, Kontan", url: "https://nasional.kontan.co.id/news/setoran-pajak-kripto-anjlok-47-hingga-november-2026" },
    ],
  },
  JP: {
    status: "published",
    facts: [
      "547 audits of crypto traders found ¥15.6 billion of undeclared income and led to ¥4.4 billion of tax and penalties (July 2025 to June 2026).",
      "That is ¥7.96 million per audit, 2.2 times the average for income tax audits.",
      "Tax paid on ordinary returns isn't split out for crypto.",
    ],
    sources: [{ title: "National Tax Agency, December 2026 (in Japanese)", url: "https://www.nta.go.jp/information/release/kokuzeicho/2026/shotoku_shohi/pdf/shotoku_shohi.pdf" }],
  },
  RU: {
    status: "published",
    facts: ["Crypto miners were expected to pay ₽567 million for 2025: ₽483 million from companies and ₽84 million from individuals.", "No figure for traders."],
    sources: [{ title: "Federal Tax Service estimate, Ultramining", url: "https://ultramining.com/news/en/russian-mining-tax-revenue-falls-below-expectations/" }],
  },
  DE: {
    status: "uncounted",
    facts: ["The government told the Bundestag in September 2025 that it has no data on tax from crypto, because returns don't list it separately."],
    sources: [{ title: "Bundestag paper 21/1707 (in German)", url: "https://dserver.bundestag.de/btd/21/017/2101707.pdf" }],
  },
  AU: none("Crypto gains are reported together with other capital gains."),
  CN: none("Only the total for all personal income tax is published."),
  NG: none("Crypto profit falls under general income tax."),
  PK: none("There is no crypto-specific rate or line on the return."),
  PH: none("Crypto profit falls under general income tax."),
  ZA: none("Reports of how many people declare are press estimates, not official counts."),
  LK: none("Crypto falls under general rules."),
  UA: none("A crypto tax law was signed on 23 December 2026 and starts on 1 July 2027."),
  VN: none("The 0.1% transfer tax started in 2026. No total has been published yet."),
  KR: { status: "untaxed", facts: ["Parliament moved the start of the tax to 1 January 2029."], sources: [{ title: "Cointelegraph, 2 December 2026", url: "https://cointelegraph.com/news/south-korean-parliament-passes-bill-delaying-crypto-tax-until-2029" }] },
  MY: { status: "untaxed", facts: ["Private investors' crypto gains aren't taxed. Trading as a business is."], sources: [] },
  SG: { status: "untaxed", facts: ["There is no capital gains tax."], sources: [] },
  TR: { status: "untaxed", facts: ["A crypto tax bill was withdrawn from parliament in March 2026."], sources: [] },
  AE: { status: "untaxed", facts: ["There is no personal income tax."], sources: [] },
};

/** Law changes for supported countries, by start date. `date` null = proposed, with no date. */
export interface RuleChange { code: CountryCode; date: string | null; /** Widely expected, not yet fixed by law */ expected?: boolean; title: string; body: string; source: Source }

export const RULE_CHANGES: RuleChange[] = [
  { code: "VN", date: "2026-03-27", title: "0.1% tax on transfers", body: "Charged on the value of each transfer through licensed platforms.", source: { title: "Baker McKenzie", url: "https://www.bakermckenzie.com/en/insight/publications/2026/05/vietnam-launches-pilot-tax-framework-for-crypto-asset-transactions" } },
  { code: "LK", date: "2026-06-03", title: "Capital gains tax up from 10% to 15%", body: "For individuals selling investment assets.", source: { title: "KPMG", url: "https://kpmg.com/us/en/taxnewsflash/news/2026/06/sri-lanka-tax-amendments-enacted.html" } },
  { code: "UA", date: "2027-07-01", title: "First crypto tax law", body: "18% income tax plus the 5% military levy on yearly net gains. Signed on 23 December 2026.", source: { title: "Cointelegraph", url: "https://cointelegraph.com/news/zelenskyy-signs-ukraines-crypto-regulation-taxation-bill-law" } },
  { code: "AU", date: "2027-07-01", title: "50% discount replaced", body: "Gains from this date get an inflation adjustment and a 30% minimum tax instead of the 50% discount.", source: { title: "AusTax AI guide to the new Acts", url: "https://austaxai.com.au/guides/cgt-discount-reform-2027-australia" } },
  { code: "JP", date: "2028-01-01", expected: true, title: "Flat rate of about 20%", body: "Only for listed coins sold through registered Japanese firms, not offshore DEX trading. The date depends on a cabinet order that hasn't been issued.", source: { title: "Min Taxes", url: "https://min-taxes.com/en/column/kaso-tsuka-zeikin-20percent-itsukara/" } },
  { code: "KR", date: "2029-01-01", title: "22% tax starts, after a fourth delay", body: "On yearly gains above ₩2.5 million. It had been due on 1 January 2027.", source: { title: "Cointelegraph", url: "https://cointelegraph.com/news/south-korean-parliament-passes-bill-delaying-crypto-tax-until-2029" } },
  { code: "DE", date: null, title: "End of the one-year tax-free rule", body: "A Finance Ministry draft would tax gains at 25%. The cabinet hasn't approved it, so today's rule stands.", source: { title: "Winheller (in German)", url: "https://winheller.com/blog/update-krypto-haltefrist-kabinett-beraet-9-dezember/" } },
];
