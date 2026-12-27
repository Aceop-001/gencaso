import type { Metadata } from "next";
import { Flag } from "@/components/Flag";
import { NewsFeed } from "@/components/NewsFeed";
import { SiteFooter } from "@/components/Socials";
import { SubHeader } from "@/components/SubHeader";
import { countryName } from "@/components/TaxBloom";
import { CHECKED, RULE_CHANGES } from "@/lib/taxStats";

export const metadata: Metadata = {
  title: "Crypto tax news, Gencaso",
  description: "Crypto tax headlines from publishers and tax offices, checked every five minutes, and the dates when new rules start.",
};
// "In force" depends on today's date
export const revalidate = 3600;

const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default function NewsPage() {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <main className="relative min-h-dvh overflow-x-clip">
      <SubHeader current="/news" />
      <div className="relative z-10 mx-auto flex max-w-[1320px] items-center justify-between gap-6 px-4 pb-14 pt-6 sm:px-8 sm:pb-20 sm:pt-12">
        <div className="min-w-0">
          <h1 className="wide text-[clamp(38px,6.4vw,100px)] leading-[0.95] text-white">Crypto tax news</h1>
          <p className="mt-5 max-w-[56ch] text-[17px] leading-relaxed text-ink-2">Headlines from crypto publishers, the US Federal Register and the UK tax office. Each one opens on the site that wrote it.</p>
        </div>
        <div aria-hidden data-medusa="" className="pointer-events-none hidden aspect-square w-[min(20vw,250px)] shrink-0 md:block" />
      </div>

      <div data-covers-water className="sheet relative z-10 rounded-t-[28px] sm:rounded-t-[44px]">
        <div className="mx-auto grid max-w-[1320px] gap-16 px-4 py-10 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-20">
          <section aria-label="Headlines" className="min-w-0"><NewsFeed /></section>
          <section aria-labelledby="dates-title" className="lg:self-start">
            <h2 id="dates-title" className="semi text-[26px] leading-tight text-ink">When rules change</h2>
            <p className="mt-2 text-[15px] leading-snug text-ink-2">Changes for countries Gencaso supports. We check these by hand, last on {CHECKED}.</p>
            {/* A strand with a bead for each date, filled once the rule is in force */}
            <ol className="relative mt-7 space-y-7 before:absolute before:bottom-3 before:left-[7px] before:top-2 before:w-[2px] before:bg-line-strong">
              {RULE_CHANGES.map((r) => {
                const started = r.date !== null && !r.expected && r.date <= today;
                return (
                  <li key={r.code + r.title} className="relative pl-8">
                    <span aria-hidden className={`absolute left-0 top-1 h-4 w-4 rounded-full border-[3px] border-action ${started ? "bg-action" : "bg-bg"}`} />
                    <p className="text-[14px] font-semibold text-link">{r.date ? `${r.expected ? "Expected from" : started ? "Since" : "From"} ${day(r.date)}` : "Proposed, no date"}</p>
                    <h3 className="mt-1 flex items-start gap-2 text-[17px] font-semibold leading-snug text-ink"><span className="mt-[3px]"><Flag code={r.code} size={20} /></span><span>{countryName(r.code)}: {r.title}</span></h3>
                    <p className="mt-1 text-[15px] leading-snug text-ink-2">{r.body} <a href={r.source.url} target="_blank" rel="noopener noreferrer" className="link">{r.source.title}</a></p>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </div>
      <SiteFooter />
    </main>
  );
}
