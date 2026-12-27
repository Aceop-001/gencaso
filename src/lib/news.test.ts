import { describe, expect, it } from "vitest";
import { FEEDS, ago, countriesIn, mergeNews, parseFeed } from "./news";
import { COUNTRY_STATS, RULE_CHANGES, TAX_MONEY, TAX_PEOPLE } from "./taxStats";
import { JURISDICTIONS } from "./tax";

const NOW = Date.UTC(2026, 11, 27);
const feed = (id: string) => FEEDS.find((f) => f.id === id)!;
const rss = (title: string, link: string, date = "Wed, 23 Dec 2026 18:08:28 +0000") => `<rss><channel><title>Feed</title><item><title>${title}</title><link>${link}</link><pubDate>${date}</pubDate></item></channel></rss>`;

describe("news feeds", () => {
  it("reads an RSS item, decodes it and drops tracking parameters", () => {
    const [i] = parseFeed(feed("cointelegraph"), rss("<![CDATA[Korea&#8217;s tax &amp; more]]>", "<![CDATA[https://cointelegraph.com/news/a?utm_source=rss&id=2]]>"), NOW);
    expect(i).toMatchObject({ title: "Korea’s tax & more", url: "https://cointelegraph.com/news/a?id=2", countries: ["KR"], official: false, at: Date.UTC(2026, 11, 23, 18, 8, 28) });
  });
  it("rejects links that leave the publisher's site or aren't https", () => {
    for (const l of ["https://evil.com/tax", "javascript:alert(1)", "http://cointelegraph.com/a", "https://cointelegraph.com.evil.com/a", "https://evilcointelegraph.com/a"]) expect(parseFeed(feed("cointelegraph"), rss("Tax", l), NOW), l).toEqual([]);
  });
  it("skips off-topic, undated and future items", () => {
    const l = "https://cointelegraph.com/a";
    expect(parseFeed(feed("cointelegraph"), rss("Reverse stock split", l), NOW)).toEqual([]);
    expect(parseFeed(feed("cointelegraph"), rss("Tax", l, "soon"), NOW)).toEqual([]);
    expect(parseFeed(feed("cointelegraph"), rss("Tax", l, "Fri, 01 Jan 2100 00:00:00 +0000"), NOW)).toEqual([]);
  });
  it("reads GOV.UK Atom and leaves out single manual pages", () => {
    const e = (t: string) => `<entry><updated>2026-12-24T14:03:38+00:00</updated><link rel="alternate" href="https://www.gov.uk/x"/><title>${t}</title></entry>`;
    expect(parseFeed(feed("hmrc"), e("Cryptoassets Manual") + e("CRYPTO75140 - Example") + e("Trusts newsletters"), NOW).map((i) => [i.title, i.countries, i.official])).toEqual([["UK tax office updates its page “Cryptoassets Manual”", ["GB"], true]]);
  });
  it("reads the Federal Register and keeps only digital asset documents", () => {
    const body = JSON.stringify({ results: [{ title: "Digital Asset Sales by Brokers", html_url: "https://www.federalregister.gov/d/1", publication_date: "2026-03-06" }, { title: "Tips", html_url: "https://www.federalregister.gov/d/2", publication_date: "2026-03-06" }] });
    expect(parseFeed(feed("irs"), body, NOW).map((i) => i.title)).toEqual(["Digital Asset Sales by Brokers"]);
  });
  it("knows countries from headlines", () => {
    expect(countriesIn("French Senate rejects tax")).toEqual(["FR"]);
    expect(countriesIn("Tell us about tax")).toEqual([]);
    expect(countriesIn("South African tax")).toEqual(["ZA"]);
    expect(countriesIn("Zelenskyy signs law")).toEqual(["UA"]);
  });
  it("merges newest first without repeats or old news", () => {
    const i = (url: string, at: number) => ({ title: "t", url, source: "s", official: false, at, countries: [] });
    expect(mergeNews([[i("a", NOW - 5), i("old", NOW - 400 * 86_400_000)], [i("b", NOW - 1), i("a", NOW - 9)]], NOW).map((x) => x.url)).toEqual(["b", "a"]);
  });
  it("words ages", () => {
    expect([ago(NOW, NOW), ago(NOW - 5 * 60_000, NOW), ago(NOW - 3 * 3_600_000, NOW), ago(Date.UTC(2026, 11, 2), NOW)]).toEqual(["just now", "5 min ago", "3 h ago", "2 Dec 2026"]);
  });
});

describe("tax statistics", () => {
  it("covers every supported country, and backs every published figure with a source", () => {
    for (const { code } of JURISDICTIONS) {
      const s = COUNTRY_STATS[code];
      expect(s.facts.length, code).toBeGreaterThan(0);
      if (s.status === "published" || s.status === "uncounted") expect(s.sources.length, code).toBeGreaterThan(0);
    }
    for (const f of [...TAX_MONEY, ...TAX_PEOPLE]) expect(COUNTRY_STATS[f.code].status, f.code).toBe("published");
    for (const u of [...Object.values(COUNTRY_STATS).flatMap((s) => s.sources), ...RULE_CHANGES.map((r) => r.source)]) expect(u.url).toMatch(/^https:\/\//);
  });
  it("converts to dollars sensibly", () => {
    expect(TAX_MONEY.map((m) => [m.code, Math.round(m.usd / 1e5) / 10])).toEqual([["IN", 69.3], ["FR", 58.4], ["ID", 48.4], ["JP", 28.5], ["RU", 6.8]]);
  });
});
