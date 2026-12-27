import { SiteFooter } from "./Socials";
import { SubHeader } from "./SubHeader";

/** Shared layout for text pages (Docs, Legal): title on the water, the text on a sheet, footer. */
export function Subpage({ title, intro, sections, children, current }: { current?: string; title: string; intro: React.ReactNode; sections: { id: string; title: string }[]; children: React.ReactNode }) {
  return (
    <main className="relative min-h-dvh overflow-x-clip">
      <SubHeader current={current} />

      <div className="relative z-10 mx-auto flex max-w-[1320px] items-center justify-between gap-6 px-4 pb-14 pt-6 sm:px-8 sm:pb-20 sm:pt-12">
        <div className="min-w-0">
          <h1 className="wide text-[clamp(38px,6.4vw,100px)] leading-[0.95] text-white">{title}</h1>
          <div className="mt-5 max-w-[60ch] text-[17px] leading-relaxed text-ink-2">{intro}</div>
        </div>
        <div aria-hidden data-medusa="" className="pointer-events-none hidden aspect-square w-[min(20vw,250px)] shrink-0 md:block" />
      </div>

      <div data-covers-water className="sheet relative z-10 rounded-t-[28px] sm:rounded-t-[44px]">
        <div className="mx-auto grid max-w-[1320px] gap-8 px-4 py-10 sm:px-8 sm:py-16 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-16">
          <nav aria-label="On this page" className="lg:sticky lg:top-8 lg:max-h-[calc(100dvh-64px)] lg:self-start lg:overflow-y-auto">
            <ul className="columns-2 gap-4 lg:columns-1">
              {sections.map((s) => (
                <li key={s.id}><a href={`#${s.id}`} className="block py-2 text-[15px] leading-snug text-ink-2 underline-offset-4 hover:text-link hover:underline">{s.title}</a></li>
              ))}
            </ul>
          </nav>
          <div className="min-w-0">{children}</div>
        </div>
      </div>

      <SiteFooter />
    </main>
  );
}

export function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-8 border-t border-line py-10 first:border-t-0 first:pt-0">
      <h2 className="semi text-[clamp(24px,2.6vw,34px)] leading-tight text-ink">{title}</h2>
      <div className="mt-5 space-y-4 text-[16px] leading-[1.65] text-ink-2 [&>p]:max-w-[72ch] [&>ul]:max-w-[72ch] [&>ol]:max-w-[72ch] [&>h3]:max-w-[72ch] [&_code]:rounded-md [&_code]:bg-surface-2 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[14px] [&_code]:text-ink [&_h3]:pt-4 [&_h3]:text-[19px] [&_h3]:font-semibold [&_h3]:text-ink [&_li]:pl-1 [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-5 [&_strong]:font-semibold [&_strong]:text-ink [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

/** Scrollable table that never widens the page on phones. */
export function DocTable({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="-mx-2 overflow-x-auto px-2">
      <table className="w-full min-w-[640px] border-collapse text-left text-[14px]">
        <thead>
          <tr className="border-b border-line-strong text-ink">
            {head.map((h) => <th key={h} className="px-2 py-2.5 font-semibold">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-line align-top">
              {r.map((c, k) => <td key={k} className="px-2 py-2.5 text-ink-2">{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
