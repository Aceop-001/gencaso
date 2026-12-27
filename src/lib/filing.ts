import type { CountryCode, TaxProfile, TaxYear } from "./tax";

/** When a tax return is due, from each tax office (or, where noted, a published guide). Checked by hand. */
export const FILING_CHECKED = "27 December 2026";

export interface Due {
  /** ISO day, or null when there is no fixed or announced date */
  date: string | null;
  what: string;
}

export interface Filing {
  dues: Due[];
  note?: string;
  source?: { title: string; url: string };
}

type Rule = (y: number, business: boolean, yearId: string) => Filing;

/** `y` is the calendar year in which the tax year ends. */
const RULES: Record<CountryCode, Rule> = {
  IN: (y, business) => ({
    dues: [{ date: business ? `${y}-08-31` : `${y}-07-31`, what: business ? "ITR-3 return, if no tax audit is needed" : "ITR-2 return" }],
    note: business ? "Cases that need a tax audit have a later date. The government often announces changes." : "The government often announces extensions.",
    source: { title: "Business Today, June 2026", url: "https://www.businesstoday.in/personal-finance/tax/story/itr-due-dates-revised-returns-and-audit-penalties-3-big-tax-changes-from-ay-2026-27-537295-2026-06-17" },
  }),
  US: (y) => ({
    dues: [{ date: `${y + 1}-04-15`, what: "File and pay" }, { date: `${y + 1}-10-15`, what: "File, if you asked for an extension by April" }],
    note: "An extension gives more time to file, not to pay. State returns have their own dates.",
    source: { title: "IRS: get an extension", url: "https://www.irs.gov/filing/get-an-extension-to-file-your-tax-return" },
  }),
  GB: (y) => ({
    dues: [{ date: `${y}-10-05`, what: "Register for Self Assessment, if you haven't before" }, { date: `${y + 1}-01-31`, what: "File online and pay" }],
    note: "Paper returns are due earlier, by 31 October.",
    source: { title: "HMRC", url: "https://www.gov.uk/self-assessment-tax-returns" },
  }),
  DE: (y) => ({
    dues: [{ date: `${y + 1}-07-31`, what: "File, if you prepare it yourself" }, { date: `${y + 2}-02-28`, what: "File, if a tax adviser prepares it" }],
    source: { title: "ZDF, tax return deadlines", url: "https://www.zdfheute.de/ratgeber/steuererklaerung-2025-frist-elster-tipps-100.html" },
  }),
  AU: (y) => ({
    dues: [{ date: `${y}-10-31`, what: "Lodge your own return" }],
    note: "A registered tax agent can usually lodge later, if you sign up with them before 31 October.",
    source: { title: "ATO", url: "https://www.ato.gov.au/individuals-and-families/your-tax-return/before-you-prepare-your-tax-return/preparing-your-tax-return" },
  }),
  JP: (y) => ({ dues: [{ date: `${y + 1}-03-15`, what: "File the final return and pay" }], source: { title: "National Tax Agency", url: "https://www.nta.go.jp/taxes/nozei/nofu/24200042/noufu_kigen.htm" } }),
  FR: (y) => ({
    dues: y === 2025
      ? [{ date: "2026-05-21", what: "File online, departments 01 to 19 and non-residents" }, { date: "2026-05-28", what: "File online, second zone" }, { date: "2026-06-04", what: "File online, third zone including Paris" }]
      : [{ date: null, what: "File online, usually between late May and early June" }],
    note: "Dates are announced each spring and depend on where you live.",
    source: { title: "Ministry of Economy", url: "https://www.economie.gouv.fr/particuliers/impot-sur-revenu-calendrier" },
  }),
  ID: (y) => ({ dues: [{ date: `${y + 1}-03-31`, what: "File the annual return (SPT)" }], note: "In 2026 this was extended to 30 April.", source: { title: "DJP", url: "https://pajak.go.id/id/artikel/lapor-spt-dulu-jangan-tunggu-ramadan-berlalu" } }),
  CN: (y) => ({ dues: [{ date: `${y + 1}-06-30`, what: "Annual reconciliation, including income from abroad" }], source: { title: "PwC Tax Summaries", url: "https://taxsummaries.pwc.com/peoples-republic-of-china/individual/tax-administration" } }),
  NG: (y) => ({ dues: [{ date: `${y + 1}-03-31`, what: "File with your state's revenue service" }], note: "Some states extend this. Lagos did in 2026.", source: { title: "allAfrica", url: "https://allafrica.com/stories/202604010560.html" } }),
  PK: (y) => ({ dues: [{ date: `${y}-09-30`, what: "File the return and wealth statement" }], source: { title: "FBR due dates", url: "https://www.fbr.gov.pk/categ/income-tax-due-dates/51149/40846/81148" } }),
  PH: (y) => ({ dues: [{ date: `${y + 1}-04-15`, what: "File and pay the annual return" }], source: { title: "BIR circular, via KPMG", url: "https://assets.kpmg.com/content/dam/kpmgsites/ph/pdf/InTAX/2026/RMC_2026-020_GudielinesforFilingAITRsfor2025.pdf" } }),
  RU: (y) => ({ dues: [{ date: `${y + 1}-04-30`, what: "File 3-NDFL" }, { date: `${y + 1}-07-15`, what: "Pay" }], source: { title: "Federal Tax Service", url: "https://www.nalog.gov.ru/rn04/taxation/taxes/dec/" } }),
  UA: (y) => ({ dues: [{ date: `${y + 1}-05-01`, what: "File the income declaration" }, { date: `${y + 1}-08-01`, what: "Pay" }], source: { title: "State Tax Service", url: "https://kyiv.tax.gov.ua/data/material/000/868/1005748/Pam_yatka_1_Deklarats_yna_kampan_ya_2026_stroki_splati_podatkovih_zobov_yazan_za_rezultatami_deklaruvannya_dohod_v_za_2025_r_k.pdf" } }),
  ZA: (_y, business, id) => ({
    dues: id === "2026"
      ? [{ date: business ? "2027-01-22" : "2026-10-23", what: business ? "File, as a provisional taxpayer" : "File, if you aren't a provisional taxpayer" }]
      : [{ date: null, what: "File during the SARS season, usually July to October" }],
    note: "SARS sets the dates each year. Provisional taxpayers get until January.",
    source: { title: "SARS filing season", url: "https://www.sars.gov.za/types-of-tax/personal-income-tax/filing-season/" },
  }),
  LK: (y) => ({
    dues: [{ date: `${y}-11-30`, what: "File the annual return" }],
    note: "Capital gains also have their own return, due about a month after a sale. Sources differ on the exact window, so check with the Inland Revenue Department. In 2026 the annual date moved to 14 December.",
    source: { title: "Sunday Times, December 2026", url: "https://www.sundaytimes.lk/261206/business-times/december-14-deadline-finer-points-every-taxpayer-should-know-before-filing-665617.html" },
  }),
  MY: (y, business) => ({
    dues: [{ date: business ? `${y + 1}-07-15` : `${y + 1}-05-15`, what: business ? "e-File Form B, if you have business income" : "e-File Form BE, if you have income to declare" }],
    source: { title: "LHDN", url: "https://www.hasil.gov.my/en/individual/individual-life-cycle/income-declaration/itrf-deadlines/" },
  }),
  SG: (y) => ({ dues: [{ date: `${y + 1}-04-18`, what: "e-File, if IRAS asks you to or you trade as a business" }], source: { title: "IRAS", url: "https://www.iras.gov.sg/taxes/individual-income-tax/basics-of-individual-income-tax/understanding-my-income-tax-filing/individuals-required-to-file-tax" } }),
  KR: () => ({ dues: [{ date: null, what: "Nothing to file for crypto before 2029" }] }),
  TR: () => ({ dues: [{ date: null, what: "No crypto declaration for individual investors" }], note: "Trading as a business is different. Ask an accountant." }),
  AE: () => ({ dues: [{ date: null, what: "Nothing to file for personal investing" }], note: "Trading as a business can fall under corporate tax. Ask an accountant." }),
  VN: () => ({ dues: [{ date: null, what: "Licensed platforms withhold the tax" }], note: "Trades elsewhere follow the self-declaration rules in Circular 41/2026." }),
};

export const filingFor = (code: CountryCode, year: TaxYear, trader: TaxProfile["traderType"]): Filing =>
  RULES[code](new Date(year.end - 1).getUTCFullYear(), trader === "business", year.id);

const DAY = 86_400_000;
export const daysUntil = (iso: string, now: number) => Math.ceil((Date.parse(`${iso}T00:00:00Z`) - Math.floor(now / DAY) * DAY) / DAY);
export const longDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
/** Calendar lines hold at most 75 bytes; longer ones continue after a line break and a space. */
const fold = (line: string) => {
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (new TextEncoder().encode(cur + ch).length > 73) {
      out.push(cur);
      cur = "";
    }
    cur += ch;
  }
  return [...out, cur].join("\r\n ");
};

/** A calendar file (.ics) with each upcoming date and a reminder two weeks before; null if none is left. */
export function calendarFile(country: string, yearId: string, f: Filing, now: number): string | null {
  const dues = f.dues.filter((d): d is { date: string; what: string } => d.date !== null && daysUntil(d.date, now) >= 0);
  if (!dues.length) return null;
  const compact = (iso: string) => iso.replace(/-/g, "");
  const stamp = new Date(now).toISOString().replace(/[-:]|\.\d+/g, "");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Gencaso//Tax dates//EN",
    ...dues.flatMap((d) => [
      "BEGIN:VEVENT",
      `UID:${compact(d.date)}-${country.replace(/\W/g, "")}-${yearId.replace(/\W/g, "")}@gencaso.xyz`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(d.date)}`,
      `DTEND;VALUE=DATE:${compact(new Date(Date.parse(d.date) + DAY).toISOString().slice(0, 10))}`,
      `SUMMARY:${esc(`${country} tax ${yearId}: ${d.what}`)}`,
      `DESCRIPTION:${esc(`Check the date with the tax office first.${f.source ? ` ${f.source.url}` : ""}`)}`,
      "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Tax date in two weeks", "TRIGGER:-P14D", "END:VALARM",
      "END:VEVENT",
    ]),
    "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}
