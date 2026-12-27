"use client";

import { useDeferredValue, useMemo, useState } from "react";
import type { WalletDataset } from "@/lib/engine/schema";
import { calendarFile, daysUntil, FILING_CHECKED, filingFor, longDay } from "@/lib/filing";
import { fmtMoney } from "@/lib/format";
import { levers, taxWithExtra } from "@/lib/guide";
import { calculateTax, type Jurisdiction, type TaxProfile, type TaxResult, type TaxYear } from "@/lib/tax";
import { saveFile } from "@/lib/client/save";

const usd0 = (n: number) => fmtMoney(n, "USD", "en-US", 0);
const change = (n: number) => (Math.abs(n) < 0.5 ? "No change" : `${n > 0 ? "+" : "−"}${usd0(Math.abs(n))}`);
const H2 = "wide text-[clamp(26px,3vw,42px)] leading-tight text-ink";

/** What moves the tax, what one more trade would do, when to file, and every year side by side. */
export function TaxGuide({ dataset, j, years, year, profile, result, onYear }: { dataset: WalletDataset; j: Jurisdiction; years: TaxYear[]; year: TaxYear; profile: TaxProfile; result: TaxResult; onYear: (id: string) => void }) {
  const { traderType, otherIncomeLocal } = profile;
  const rows = useMemo(() => levers(dataset, j.code, j.name, year, { traderType, otherIncomeLocal }), [dataset, j, year, traderType, otherIncomeLocal]);
  const biggest = Math.max(1, ...rows.map((r) => Math.abs(r.effect)));
  return (
    <>
      {result.taxUsd !== null && (
        <section aria-labelledby="guide-title" className="mt-16 lg:mt-24">
          <h2 id="guide-title" className={H2}>What moves your tax</h2>
          <p className="mt-3 max-w-[66ch] text-[16px] leading-relaxed text-ink-2">We ran {j.name}&apos;s rules again on your own trades, changing one thing each time. The amount is how much that one thing changes the tax for {year.id}.</p>
          <div className="mt-8 grid gap-12 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-20">
            <ul>
              {rows.map((r) => (
                <li key={r.id} className="border-t border-line py-5 first:border-t-0 first:pt-0">
                  <div className="flex items-baseline justify-between gap-6">
                    <h3 className="text-[18px] font-semibold leading-snug text-ink">{r.title}</h3>
                    <span className={`shrink-0 ${Math.abs(r.effect) < 0.5 ? "text-[15px] text-ink-3" : `semi text-[22px] ${r.effect < 0 ? "text-good" : "text-bad"}`}`}>{change(r.effect)}</span>
                  </div>
                  {Math.abs(r.effect) >= 0.5 && <div aria-hidden className={`mt-2.5 h-2 rounded-full ${r.effect < 0 ? "bg-good" : "bg-bad"}`} style={{ width: `${Math.max(1.5, (Math.abs(r.effect) / biggest) * 100)}%` }} />}
                  <p className="mt-2 max-w-[60ch] text-[15px] leading-snug text-ink-2">{r.body}</p>
                </li>
              ))}
            </ul>
            <WhatIf dataset={dataset} j={j} year={year} profile={profile} base={result.taxUsd} />
          </div>
        </section>
      )}
      <div className="mt-16 grid gap-14 lg:mt-24 lg:grid-cols-2 lg:gap-20">
        <WhenToFile dataset={dataset} j={j} year={year} profile={profile} result={result} />
        <EveryYear dataset={dataset} j={j} years={years} year={year} profile={profile} onYear={onYear} />
      </div>
    </>
  );
}

function WhatIf({ dataset, j, year, profile, base }: { dataset: WalletDataset; j: Jurisdiction; year: TaxYear; profile: TaxProfile; base: number }) {
  const [extra, setExtra] = useState(10_000);
  const at = useDeferredValue(extra);
  const { traderType, otherIncomeLocal } = profile;
  const tax = useMemo(() => taxWithExtra(dataset, j.code, year, { traderType, otherIncomeLocal }, at) ?? base, [dataset, j, year, traderType, otherIncomeLocal, at, base]);
  const diff = tax - base;
  return (
    <div className="self-start rounded-[24px] bg-action p-6 text-on-action sm:p-8">
      <h3 className="semi text-[22px] leading-tight">One more trade</h3>
      <label htmlFor="what-if" className="mt-4 block text-[16px]">If another perp trade had {at < 0 ? "lost" : "made"} <strong className="num font-semibold">{usd0(Math.abs(at))}</strong></label>
      <input id="what-if" type="range" min={-50_000} max={50_000} step={1_000} value={extra} onChange={(e) => setExtra(Number(e.target.value))} aria-valuetext={`${extra < 0 ? "Loss" : "Profit"} of ${usd0(Math.abs(extra))}`} className="mt-3 h-11 w-full cursor-pointer accent-[#ffe36b]" />
      <div className="flex justify-between text-[14px]"><span>Lost $50,000</span><span>Made $50,000</span></div>
      <p className="mt-6 text-[16px]">Your tax would be</p>
      <output htmlFor="what-if" className="wide mt-1 block text-[clamp(34px,4vw,56px)] leading-none">{usd0(tax)}</output>
      <p className="mt-3 text-[16px] leading-snug">
        {Math.abs(diff) < 0.5 ? "The same as now." : `${usd0(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than now${at !== 0 && (at > 0) === (diff > 0) ? `, or ${((diff / at) * 100).toFixed(1)}% of that ${at > 0 ? "profit" : "loss"}` : ""}.`}
      </p>
    </div>
  );
}

function WhenToFile({ dataset, j, year, profile, result }: { dataset: WalletDataset; j: Jurisdiction; year: TaxYear; profile: TaxProfile; result: TaxResult }) {
  const f = filingFor(j.code, year, profile.traderType);
  // Today, not when the wallet was read: a report can stay open for days
  const [now] = useState(() => Date.now());
  const ics = calendarFile(j.name, year.id, f, now);
  const noCost = dataset.events.filter((e) => e.type === "NFT_SELL" && e.verification === "missing" && e.timestamp >= year.start && e.timestamp < year.end).length;
  const failed = dataset.providers.filter((p) => p.status === "error").length;
  const todo = [
    noCost > 0 && `Find what you paid for ${noCost === 1 ? "1 NFT" : `${noCost} NFTs`}. Without a cost, ${noCost === 1 ? "its gain is" : "their gains are"} left out of this estimate.`,
    failed > 0 && `Read the wallet again. ${failed === 1 ? "One source" : `${failed} sources`} didn't answer, so trades may be missing.`,
    dataset.dataWarnings.length > 0 && "Read the gaps listed under \"Where the data came from\".",
    ...result.missing,
    "Add trades on exchanges and in other wallets. This estimate only covers what was read here.",
    "Download the spreadsheet and keep it with your records.",
  ].filter((x): x is string => !!x);
  return (
    <section aria-labelledby="file-title">
      <h2 id="file-title" className={H2}>When to file</h2>
      <ul className="mt-6">
        {f.dues.map((d) => {
          const left = d.date ? daysUntil(d.date, now) : null;
          return (
            <li key={d.what} className="border-t border-line py-4 first:border-t-0 first:pt-0">
              {d.date && <p className="flex flex-wrap items-baseline justify-between gap-x-6"><span className="semi text-[22px] text-ink">{longDay(d.date)}</span><span className={`text-[15px] font-semibold ${left! < 0 ? "text-ink-3" : left! <= 60 ? "text-bad" : "text-good"}`}>{left! < 0 ? "Passed" : left === 0 ? "Today" : left === 1 ? "Tomorrow" : `${left} days left`}</span></p>}
              <p className={d.date ? "mt-0.5 text-[16px] text-ink-2" : "text-[18px] font-semibold text-ink"}>{d.what}</p>
            </li>
          );
        })}
      </ul>
      {f.dues.every((d) => d.date && daysUntil(d.date, now) < 0) && result.taxLocal > 0 && <p className="mt-2 text-[15px] leading-snug text-ink-2">If you haven&apos;t filed, you usually still can. Penalties tend to grow with time.</p>}
      <p className="mt-2 text-[14px] leading-relaxed text-ink-3">
        {f.note && `${f.note} `}Dates can move for weekends or extensions. {f.source ? <>Checked {FILING_CHECKED}: <a href={f.source.url} target="_blank" rel="noopener noreferrer" className="link">{f.source.title}</a>.</> : `Checked ${FILING_CHECKED}.`}
      </p>
      {ics && <button type="button" onClick={() => saveFile(ics, `gencaso-${j.code}-${year.id.replace(/\W/g, "-")}-dates.ics`, "text/calendar")} className="btn btn-line mt-5">Add to my calendar</button>}
      <h3 className="mt-9 text-[18px] font-semibold text-ink">What to prepare</h3>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-ink-2 marker:text-link">{result.reporting.map((r) => <li key={r}>{r}</li>)}</ul>
      <h3 className="mt-7 text-[18px] font-semibold text-ink">Before you file</h3>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-ink-2 marker:text-link">{todo.map((t) => <li key={t}>{t}</li>)}</ul>
    </section>
  );
}

function EveryYear({ dataset, j, years, year, profile, onYear }: { dataset: WalletDataset; j: Jurisdiction; years: TaxYear[]; year: TaxYear; profile: TaxProfile; onYear: (id: string) => void }) {
  const { traderType, otherIncomeLocal } = profile;
  const rows = useMemo(() => years.map((y) => ({ y, r: calculateTax(dataset, j.code, y, { traderType, otherIncomeLocal }) })), [dataset, j, years, traderType, otherIncomeLocal]);
  const [now] = useState(() => Date.now());
  const local = (n: number) => fmtMoney(n, j.currency, j.locale, 0);
  const carries = rows.some(({ r }) => r.carryForwardLossLocal > 0);
  return (
    <section aria-labelledby="years-title">
      <h2 id="years-title" className={H2}>Every year at once</h2>
      <ul className="mt-6">
        {rows.map(({ y, r }) => {
          const next = filingFor(j.code, y, traderType).dues.find((d) => d.date);
          return (
            <li key={y.id} className="border-t border-line first:border-t-0">
              <button type="button" onClick={() => onYear(y.id)} aria-pressed={y.id === year.id} className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 rounded-[12px] px-3 py-4 text-left transition-colors hover:bg-surface-2 aria-pressed:bg-surface-2">
                <span className="text-[18px] font-semibold text-ink underline-offset-4 group-hover:underline">{y.id}</span>
                <span className="semi text-[22px] text-ink">{r.taxUsd !== null ? usd0(r.taxUsd) : local(r.taxLocal)}</span>
                <span className="text-[14px] text-ink-2">
                  {r.unsupportedYear ? "No verified rules for this year" : y.end > now ? "Still running" : next?.date ? `Due ${longDay(next.date)}` : "No fixed date"}
                </span>
                <span className="text-right text-[14px] text-ink-2">{r.carryForwardLossLocal > 0 ? `${local(r.carryForwardLossLocal)} loss to carry forward` : ""}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 max-w-[60ch] text-[14px] leading-relaxed text-ink-3">
        Choose a year to see its working. Every year uses the trader type and other income you entered above.{carries && " Each year is worked out on its own: a loss carried forward isn't taken off the next year here, so that year's tax may be lower than shown."}
      </p>
    </section>
  );
}
