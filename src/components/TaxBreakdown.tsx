"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { fmtMoney } from "@/lib/format";
import type { Jurisdiction, TaxResult } from "@/lib/tax";

function Section({ title, count, children, defaultOpen = false }: { title: string; count?: number; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-t border-line">
      <h3>
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-3 py-4 text-left text-[17px] font-semibold text-ink">
          <span className="flex-1">{title}{count !== undefined && <span className="ml-2 font-normal text-ink-3">{count}</span>}</span>
          <svg width="18" height="18" viewBox="0 0 18 18" className={`text-link transition-transform duration-300 ${open ? "rotate-45" : ""}`} aria-hidden><path d="M9 3v12M3 9h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        </button>
      </h3>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }} className="overflow-hidden">
            <div className="max-w-[72ch] pb-6 text-[15px] leading-relaxed text-ink-2">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const List = ({ items }: { items: string[] }) => <ul className="list-disc space-y-2 pl-5 marker:text-link">{items.map((x) => <li key={x}>{x}</li>)}</ul>;

export function TaxBreakdown({ result, j }: { result: TaxResult; j: Jurisdiction }) {
  const m = (n: number) => fmtMoney(n, result.currency, j.locale);
  return (
    <section aria-labelledby="working-title">
      <h2 id="working-title" className="wide text-[clamp(26px,3vw,42px)] leading-tight text-ink">How {j.name} taxes it</h2>
      <ul className="mt-6 pb-4">
        {result.lines.map((l) => (
          <li key={l.label} className="border-t border-line py-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <h3 className="text-[18px] font-semibold text-ink">{l.label}</h3>
              <span className="semi text-[19px] text-ink">{m(l.taxLocal)}</span>
            </div>
            <p className="mt-1 text-[15px] text-ink-2">{l.category}. {l.rate ? `${l.rate} on ${m(l.baseLocal)}` : `On ${m(l.baseLocal)}`}.</p>
            <p className="mt-2 max-w-[72ch] text-[15px] leading-relaxed text-ink-2">{l.explanation}</p>
            <p className="mt-1 text-[14px] text-ink-3">{l.rule}</p>
          </li>
        ))}
      </ul>
      {result.carryForwardLossLocal > 0 && <p className="pb-4 text-[15px] font-semibold text-warn">Loss carried forward: {m(result.carryForwardLossLocal)}</p>}
      <Section title="What remains uncertain" count={result.uncertainties.length} defaultOpen><List items={result.uncertainties} /></Section>
      {result.missing.length > 0 && <Section title="Missing data" count={result.missing.length} defaultOpen><List items={result.missing} /></Section>}
      <Section title="Methodology" count={result.methodology.length}><List items={result.methodology} /></Section>
      <Section title="Residency and assumptions" count={result.assumptions.length}><List items={result.assumptions} /></Section>
      <Section title="Reporting requirements" count={result.reporting.length}><List items={result.reporting} /></Section>
      <Section title="Legal references" count={result.references.length}>
        <ul className="space-y-2">
          {result.references.map((r) => (
            <li key={r.title}><a href={r.url} target="_blank" rel="noreferrer noopener" className="link">{r.title}</a></li>
          ))}
        </ul>
      </Section>
      <Section title="Calculation details">
        <ul className="space-y-1">
          <li>Rules version {result.moduleVersion}, {result.rulesEffective}</li>
          <li>Tax year {result.taxYear.label}, {result.eventsInYear.toLocaleString()} events</li>
          {result.usdRate && <li>1 USD = {result.usdRate.rate} {result.currency} on {result.usdRate.date}</li>}
        </ul>
      </Section>
    </section>
  );
}
