import type { Metadata } from "next";
import { Flag } from "@/components/Flag";
import { PeopleDots } from "@/components/PeopleDots";
import { SiteFooter } from "@/components/Socials";
import { SubHeader } from "@/components/SubHeader";
import { TaxBloom } from "@/components/TaxBloom";
import { SOCIAL } from "@/lib/social";
import { JURISDICTIONS } from "@/lib/tax";
import { CHECKED, COUNTRY_STATS, STATUS_TEXT, TRENDS, type Status, type Trend } from "@/lib/taxStats";

export const metadata: Metadata = {
  title: "Who pays crypto tax, Gencaso",
  description: "How much crypto tax governments collect and how many people report it, country by country, with a source for every figure.",
};

const ORDER: Status[] = ["published", "uncounted", "unknown", "untaxed"];
const inGroup = (s: Status) => JURISDICTIONS.filter((j) => COUNTRY_STATS[j.code].status === s);

export default function StatsPage() {
  const h2 = "wide max-w-[18ch] text-balance text-[clamp(32px,4.6vw,68px)] leading-[0.98]";
  return (
    <main className="relative min-h-dvh overflow-x-clip">
      <SubHeader current="/stats" />
      <div className="relative z-10 mx-auto flex max-w-[1320px] items-center justify-between gap-6 px-4 pt-6 sm:px-8 sm:pt-12">
        <div className="min-w-0">
          <h1 className="wide text-[clamp(38px,6.4vw,100px)] leading-[0.95] text-white">Who pays crypto tax</h1>
          <p className="mt-5 max-w-[58ch] text-[17px] leading-relaxed text-ink-2">Most governments don&apos;t say. Of the {JURISDICTIONS.length} countries Gencaso supports, {inGroup("published").length} have put real numbers on record. Here they all are, with their sources, checked on {CHECKED}.</p>
        </div>
        <div aria-hidden data-medusa="" className="pointer-events-none hidden aspect-square w-[min(20vw,250px)] shrink-0 md:block" />
      </div>

      <section aria-labelledby="money-title" className="relative z-10 mx-auto max-w-[1320px] px-4 pt-20 sm:px-8 sm:pt-32">
        <h2 id="money-title" className={`${h2} text-white`}>What tax offices brought in</h2>
        <p className="mb-12 mt-5 max-w-[60ch] text-[17px] leading-relaxed text-ink-2">The bigger the bell, the more money. Pink is tax collected in the ordinary way. Yellow is tax and penalties billed after audits, so the two aren&apos;t the same thing.</p>
        <TaxBloom />
      </section>

      <section aria-labelledby="people-title" className="relative z-10 mx-auto max-w-[1320px] px-4 pb-24 pt-24 sm:px-8 sm:pb-36 sm:pt-40">
        <h2 id="people-title" className={`${h2} text-white`}>How many people report it</h2>
        <p className="mb-12 mt-5 max-w-[60ch] text-[17px] leading-relaxed text-ink-2">One dot is a thousand people. Each country counts something slightly different, so read the line under the number before comparing.</p>
        <PeopleDots />
      </section>

      <div data-covers-water className="sheet relative z-10 rounded-t-[28px] sm:rounded-t-[44px]">
        <div className="mx-auto max-w-[1320px] px-4 py-14 sm:px-8 sm:py-24">
          <section aria-labelledby="trend-title">
            <h2 id="trend-title" className={`${h2} text-ink`}>Where it&apos;s heading</h2>
            <div className="mt-10 grid gap-14 lg:grid-cols-[2fr_5fr_2fr] lg:gap-12">{TRENDS.map((t) => <Bars key={t.code} trend={t} />)}</div>
          </section>

          <section aria-labelledby="report-title" className="mt-24 sm:mt-36">
            <h2 id="report-title" className={`${h2} text-ink`}>Country by country</h2>
            {ORDER.map((s) => (
              <div key={s} className="mt-12 grid gap-x-16 gap-y-4 lg:grid-cols-[260px_minmax(0,1fr)]">
                <div className="lg:sticky lg:top-8 lg:self-start">
                  <h3 className="semi text-[22px] leading-tight text-ink">{STATUS_TEXT[s].title}</h3>
                  <p className="mt-2 max-w-[44ch] text-[15px] leading-snug text-ink-2">{STATUS_TEXT[s].body}</p>
                </div>
                <ul className="border-t border-line-strong">
                  {inGroup(s).map((j) => {
                    const c = COUNTRY_STATS[j.code];
                    return (
                      <li key={j.code} className="grid gap-x-8 gap-y-2 border-b border-line py-5 sm:grid-cols-[190px_minmax(0,1fr)]">
                        <h4 className="flex items-center gap-3 self-start text-[18px] font-semibold text-ink"><Flag code={j.code} size={24} />{j.name}</h4>
                        <div className="space-y-1.5 text-[16px] leading-relaxed text-ink-2">
                          {c.facts.map((f) => <p key={f} className="max-w-[70ch]">{f}</p>)}
                          {c.sources.map((x) => <p key={x.url} className="text-[14px]"><a href={x.url} target="_blank" rel="noopener noreferrer" className="link">{x.title}</a></p>)}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>

          <section aria-labelledby="method-title" className="mt-24">
            <h2 id="method-title" className="semi text-[26px] text-ink">How to read these numbers</h2>
            <div className="mt-4 max-w-[72ch] space-y-3 text-[16px] leading-relaxed text-ink-2">
              <p>Every figure comes from a tax office, a parliament or an official audit, either directly or through press quoting it. We don&apos;t estimate missing ones.</p>
              <p>Dollar amounts use the average exchange rate over the period each figure covers, so they are approximate. Years differ too: each country has its own tax year and publishes on its own schedule.</p>
              <p>&quot;No official figure found&quot; means we looked and found none. If you know of one, <a href={SOCIAL.x.url} target="_blank" rel="noopener noreferrer" className="link">tell us on X</a> and we&apos;ll add it.</p>
            </div>
          </section>
        </div>
      </div>
      <SiteFooter />
    </main>
  );
}

function Bars({ trend }: { trend: Trend }) {
  const max = Math.max(...trend.bars.map((b) => b.value));
  return (
    <figure className="flex flex-col">
      <figcaption className="lg:min-h-[132px]">
        <h3 className="flex items-start gap-2.5 text-[19px] font-semibold leading-snug text-ink"><span className="mt-1"><Flag code={trend.code} size={22} /></span><span>{trend.title}</span></h3>
        <p className="mt-1.5 text-[14px] leading-snug text-ink-2">{trend.unit}</p>
      </figcaption>
      <ol className="mt-6 flex h-[260px] items-stretch gap-2 border-b-2 border-ink">
        {trend.bars.map((b) => (
          <li key={b.label} className="flex max-w-[120px] flex-1 flex-col justify-end" aria-label={`${b.label}: ${b.shown}`}>
            <span className="num pb-1.5 text-center text-[16px] font-semibold text-ink">{b.shown}</span>
            <span className={`block rounded-t-[10px] ${b.partial ? "border-2 border-b-0 border-dashed border-action bg-surface-2" : "bg-action"}`} style={{ height: `${(b.value / max) * 86}%` }} />
          </li>
        ))}
      </ol>
      <div aria-hidden className="mt-2 flex gap-2">{trend.bars.map((b) => <span key={b.label} className="num max-w-[120px] flex-1 text-center text-[14px] text-ink-2">{b.label}</span>)}</div>
    </figure>
  );
}
