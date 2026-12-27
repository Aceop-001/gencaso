"use client";

import { animate, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import type { WalletDataset } from "@/lib/engine/schema";
import { dailySeries, summarize } from "@/lib/engine/summary";
import { walletLabel, walletsOf } from "@/lib/engine/combine";
import { fmtDate, fmtMoney, fmtPct, fmtSigned, shortAddr } from "@/lib/format";
import { protocolById } from "@/lib/registry";
import { downloadWorkbook } from "@/lib/workbook";
import { calculateTax, jurisdiction, taxYearsWithActivity, type CountryCode, type TaxProfile } from "@/lib/tax";
import { Ask } from "./Ask";
import { CountrySelect } from "./CountrySelect";
import { EventsTable } from "./EventsTable";
import { PnlChart } from "./PnlChart";
import { TaxBreakdown } from "./TaxBreakdown";
import { TaxCardButton } from "./TaxCard";
import { TaxGuide } from "./TaxGuide";

function AnimatedUsd({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(value);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      el.textContent = fmtMoney(value);
      prev.current = value;
      return;
    }
    const c = animate(prev.current, value, { duration: 0.7, ease: [0.2, 0.8, 0.2, 1], onUpdate: (v) => (el.textContent = fmtMoney(v)) });
    prev.current = value;
    return () => c.stop();
  }, [value]);
  return <span ref={ref}>{fmtMoney(value)}</span>;
}

/** One line of the statement. `total` lines close a group. */
function Line({ label, value, note, tone, total }: { label: string; value: string; note?: string; tone?: "good" | "bad"; total?: boolean }) {
  return (
    <div className={`grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 ${total ? "border-t-2 border-ink py-4" : "border-t border-line py-3 first:border-t-0"}`}>
      <dt className={total ? "semi text-[19px] text-ink" : "text-[16px] text-ink-2"}>{label}</dt>
      <dd className={`text-right ${total ? "semi text-[22px]" : "num text-[17px] font-semibold"} ${tone === "good" ? "text-good" : tone === "bad" ? "text-bad" : "text-ink"}`}>{value}</dd>
      {note && <dd className="col-span-2 mt-0.5 text-[14px] text-ink-3">{note}</dd>}
    </div>
  );
}

export function Results({ dataset, country, onCountry, onReset, onRefresh }: { dataset: WalletDataset; country: CountryCode; onCountry: (c: CountryCode) => void; onReset: () => void; onRefresh: () => void }) {
  const j = jurisdiction(country);
  const years = useMemo(() => taxYearsWithActivity(j, dataset), [j, dataset]);
  const [yearByCountry, setYearByCountry] = useState<Partial<Record<CountryCode, string>>>({});
  const [traderType, setTraderType] = useState<TaxProfile["traderType"]>("individual");
  const [otherIncome, setOtherIncome] = useState<Partial<Record<CountryCode, number>>>({});
  // Default to the latest completed tax year (the one being filed), else the current one.
  const year = years.find((y) => y.id === yearByCountry[country]) ?? years.find((y) => y.end <= dataset.fetchedAt) ?? years[0];
  const profile: TaxProfile = { traderType, otherIncomeLocal: otherIncome[country] ?? 0 };

  // Country switch = pure local recalculation over the cached dataset. No network.
  const { result, ms } = useMemo(() => {
    if (!year) return { result: null, ms: 0 };
    const t = performance.now();
    const r = calculateTax(dataset, country, year, profile);
    return { result: r, ms: performance.now() - t };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset, country, year, traderType, profile.otherIncomeLocal]);

  const yearEvents = useMemo(() => (year ? dataset.events.filter((e) => e.timestamp >= year.start && e.timestamp < year.end) : []), [dataset, year]);
  const s = useMemo(() => summarize(yearEvents), [yearEvents]);
  const series = useMemo(() => dailySeries(yearEvents), [yearEvents]);
  const rate = result?.usdRate?.rate;
  const toUsd = (local: number) => (rate ? local / rate : null);
  const effective = result?.taxUsd != null && s.netTradingResult > 0 ? result.taxUsd / s.netTradingResult : null;

  const wallets = walletsOf(dataset);
  const { prediction, nft } = s;
  const parts = [
    prediction.winningMarkets + prediction.losingMarkets > 0 && `Includes ${fmtSigned(prediction.net)} from prediction markets (${prediction.winningMarkets} won, ${prediction.losingMarkets} lost).`,
    nft.sold > 0 && `Includes ${fmtSigned(nft.realized)} from ${nft.sold} NFT ${nft.sold === 1 ? "sale" : "sales"}${nft.noBasis ? `, ${nft.noBasis} with no known cost` : ""}.`,
  ].filter(Boolean).join(" ");
  const local = (n: number) => fmtMoney(n, result!.currency, j.locale);

  if (!year || !result) {
    return (
      <section className="relative z-10 mx-auto max-w-[1320px] px-4 py-10 sm:px-8">
        <div className="sheet max-w-2xl rounded-[24px] p-6 sm:p-10">
          <h1 className="semi text-[28px] leading-tight text-ink">No supported trades found</h1>
          <p className="mt-3 text-[16px] leading-relaxed text-ink-2">We checked {dataset.providers.map((p) => protocolById(p.protocol)?.name ?? p.provider).join(", ")} for {walletLabel(dataset)}. There was nothing taxable, so no tax was calculated.</p>
          <ProviderList dataset={dataset} />
          {dataset.dataWarnings.length > 0 && <ul className="mt-5 space-y-2 text-[14px] text-warn">{dataset.dataWarnings.map((w) => <li key={w}>{w}</li>)}</ul>}
          <button onClick={onReset} className="btn btn-main mt-8">Try another wallet</button>
        </div>
      </section>
    );
  }

  return (
    <div className="relative z-10">
      {/* The answer, on the water */}
      <section aria-labelledby="tax-title" className="mx-auto grid max-w-[1320px] items-center gap-x-10 px-4 pb-14 sm:px-8 lg:min-h-[min(620px,72vh)] lg:grid-cols-[minmax(0,1.35fr)_minmax(0,.65fr)]">
        <div aria-hidden className="pointer-events-none flex justify-center pb-24 pt-2 lg:order-2 lg:pb-32">
          <div data-medusa="pin" className="aspect-square w-[min(46vw,190px)] lg:w-[min(24vw,38vh)]" />
        </div>
        <div className="min-w-0">
          <p className="text-[15px] text-ink-2" title={wallets.join("\n")}>
            <span className="font-semibold text-white">{dataset.isDemo ? "Demo wallet" : walletLabel(dataset).replace(" · ", ": ")}</span>
            {wallets.length > 1 && <span> ({wallets.map(shortAddr).join(", ")})</span>}, read {fmtDate(dataset.fetchedAt)} UTC
          </p>
          <h1 id="tax-title" className="mt-6 text-[clamp(20px,2.2vw,30px)] font-semibold leading-tight text-white">Estimated tax in {j.name}</h1>
          <p className="wide mt-2 text-[clamp(44px,8.6vw,132px)] leading-[0.95] text-white" aria-live="polite">{result.taxUsd != null ? <AnimatedUsd value={result.taxUsd} /> : "No USD rate"}</p>
          <p className="mt-4 text-[17px] text-ink-2">
            {result.currency !== "USD" ? `${local(result.taxLocal)} at the ${result.taxYear.label} year-end rate` : `US dollars, federal income tax, ${result.taxYear.label}`}
          </p>
          {result.taxUsd == null && <p className="mt-2 text-[15px] text-warn">There is no {result.currency} to USD rate for this year, so the amount is only shown in {result.currency}.</p>}
          {result.unsupportedYear && <p className="mt-3 max-w-[60ch] text-[15px] text-warn">Gencaso has no verified rules for {result.unsupportedYear}.</p>}
          {result.provisional && <p className="mt-3 max-w-[60ch] text-[15px] text-warn">Provisional: {result.provisional}</p>}
          <div className="mt-7 flex flex-wrap gap-3">
            {result.taxUsd != null && (
              <TaxCardButton
                data={{
                  country: j.code,
                  countryName: j.name,
                  taxUsd: result.taxUsd,
                  localLine: result.currency !== "USD" ? local(result.taxLocal) : undefined,
                  yearLabel: result.taxYear.label,
                  yearId: year.id,
                  inProgress: year.end > dataset.fetchedAt,
                  netTradingResult: s.netTradingResult,
                  taxableUsd: toUsd(result.taxableLocal),
                  effective,
                  address: wallets.length > 1 || dataset.cefi ? walletLabel(dataset) : dataset.address,
                  isDemo: !!dataset.isDemo,
                  moduleVersion: result.moduleVersion,
                  provisional: result.provisional,
                }}
              />
            )}
            <button onClick={onReset} className="btn btn-line">Try another wallet</button>
            {!dataset.isDemo && !dataset.cefi && <button onClick={onRefresh} className="btn btn-line">Sync new activity</button>}
          </div>
        </div>
      </section>

      {/* The working, on a sheet */}
      <motion.div data-covers-water className="sheet relative rounded-t-[28px] pb-16 sm:rounded-t-[44px] sm:pb-24" initial={{ y: 90 }} animate={{ y: 0 }} transition={{ type: "spring", stiffness: 120, damping: 22 }}>
        <div className="mx-auto max-w-[1320px] px-4 sm:px-8">
          <div className="grid grid-cols-1 gap-3 py-6 sm:grid-cols-2 sm:py-8 lg:grid-cols-[1.2fr_1fr_1fr_1fr]">
            <div>
              <span className="mb-1.5 block text-[14px] font-semibold text-ink-2">Country</span>
              <CountrySelect value={country} onChange={onCountry} size="sm" />
            </div>
            <label className="block" htmlFor="taxyear">
              <span className="mb-1.5 block text-[14px] font-semibold text-ink-2">Tax year</span>
              <select id="taxyear" value={year.id} onChange={(e) => setYearByCountry((m) => ({ ...m, [country]: e.target.value }))} className="field w-full">
                {years.map((y) => <option key={y.id} value={y.id}>{y.id}{!j.supportedYears.includes(y.id) ? " (unsupported)" : y.end > dataset.fetchedAt ? " (in progress)" : ""}</option>)}
              </select>
            </label>
            <label className="block" htmlFor="tradertype">
              <span className="mb-1.5 block text-[14px] font-semibold text-ink-2">You trade as</span>
              <select id="tradertype" value={traderType} onChange={(e) => setTraderType(e.target.value as TaxProfile["traderType"])} className="field w-full">
                <option value="individual">An individual investor</option>
                <option value="business">A business or trader</option>
              </select>
            </label>
            <label className="block" htmlFor="otherincome">
              <span className="mb-1.5 block text-[14px] font-semibold text-ink-2">Other income this year ({j.currency})</span>
              <input
                id="otherincome"
                type="number"
                min={0}
                step={1000}
                inputMode="numeric"
                value={otherIncome[country] ?? 0}
                onChange={(e) => setOtherIncome((m) => ({ ...m, [country]: Math.max(0, Number(e.target.value) || 0) }))}
                className="field w-full"
              />
            </label>
          </div>

          {dataset.isDemo && (
            <p className="mb-8 rounded-[14px] bg-[#ffe9f4] px-5 py-4 text-[15px] leading-relaxed text-[#5b0a3a]" role="note">
              <strong>These trades are made up.</strong> The demo wallet shows how the calculation works. It is nobody&apos;s real tax bill.
            </p>
          )}

          <div className="grid gap-12 border-t border-line pt-10 lg:grid-cols-2 lg:gap-20 lg:pt-14">
            <section aria-labelledby="statement-title">
              <h2 id="statement-title" className="wide text-[clamp(26px,3vw,42px)] leading-tight text-ink">From trades to tax</h2>
              <dl className="mt-6">
                <Line label="Profitable trades" value={`+${fmtMoney(s.realizedProfit)}`} tone="good" />
                <Line label="Losing trades" value={`−${fmtMoney(s.realizedLoss)}`} tone="bad" />
                <Line label="Funding" value={fmtSigned(s.netFunding)} note={`Received ${fmtMoney(s.fundingReceived)}, paid ${fmtMoney(s.fundingPaid)}`} />
                <Line label={s.fees < 0 ? "Trading fee rebates" : "Trading fees"} value={fmtSigned(-s.fees)} />
                {s.rewards !== 0 && <Line label="Rewards" value={fmtSigned(s.rewards)} />}
                <Line total label="Net trading result" value={fmtSigned(s.netTradingResult)} tone={s.netTradingResult >= 0 ? "good" : "bad"} note={parts || undefined} />
                <Line label={`Amount ${j.name} taxes`} value={toUsd(result.taxableLocal) != null ? fmtMoney(toUsd(result.taxableLocal)!) : "n/a"} note={result.currency !== "USD" ? local(result.taxableLocal) : undefined} />
                <Line total label="Estimated tax" value={result.taxUsd != null ? fmtMoney(result.taxUsd) : local(result.taxLocal)} note={effective != null ? `${fmtPct(effective)} of your net trading result` : undefined} />
              </dl>
              <p className="mt-5 max-w-[62ch] text-[14px] leading-relaxed text-ink-3">
                An estimate under {j.name}&apos;s rules, for comparison. Choosing a country doesn&apos;t change where you owe tax, and this is not professional tax advice. Changing the country recalculates here, in {ms < 1 ? "under 1" : ms.toFixed(1)} ms, without reading the wallet again.
              </p>
            </section>
            <div className="space-y-12">
              <section aria-labelledby="chart-title">
                <h2 id="chart-title" className="semi mb-5 text-[22px] text-ink">Running total, before tax</h2>
                <PnlChart data={series} />
              </section>
              <SheetExport onDownload={() => downloadWorkbook(dataset, result, profile, j)} />
            </div>
          </div>

          <TaxGuide dataset={dataset} j={j} years={years} year={year} profile={profile} result={result} onYear={(id) => setYearByCountry((m) => ({ ...m, [country]: id }))} />

          <section aria-labelledby="ask-title" className="mt-16 lg:mt-24">
            <h2 id="ask-title" className="wide mb-6 text-[clamp(26px,3vw,42px)] leading-tight text-ink">Ask about these trades</h2>
            <Ask result={{ dataset, country, year: year.id, profile }} />
          </section>

          <div className="mt-16 grid gap-12 lg:mt-24 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-20">
            <TaxBreakdown result={result} j={j} />
            <section aria-labelledby="sources-title">
              <h2 id="sources-title" className="semi text-[22px] text-ink">Where the data came from</h2>
              <ProviderList dataset={dataset} />
              {dataset.dataWarnings.length > 0 && (
                <div className="mt-6 rounded-[14px] bg-[#fff1cf] p-5 text-[14px] leading-relaxed text-[#5c3a00]">
                  <h3 className="font-semibold">Gaps to know about</h3>
                  <ul className="mt-2 space-y-2">{dataset.dataWarnings.map((w) => <li key={w}>{w}</li>)}</ul>
                </div>
              )}
              {dataset.openPositions.length > 0 && (
                <div className="mt-8">
                  <h3 className="text-[16px] font-semibold text-ink">{dataset.openPositions.length === 1 ? "1 position still open" : `${dataset.openPositions.length} positions still open`}</h3>
                  <p className="text-[14px] text-ink-3">Not taxed until they close.</p>
                  <ul className="mt-3 text-[14px]">
                    {dataset.openPositions.slice(0, 6).map((p, i) => (
                      <li key={i} className="flex justify-between gap-4 border-t border-line py-2 text-ink-2">
                        <span className="truncate">{p.quantity.toLocaleString(undefined, { maximumFractionDigits: 4 })} {p.market?.name ?? p.asset}</span>
                        {p.unrealizedPnlUsd !== undefined && <span className={`num ${p.unrealizedPnlUsd >= 0 ? "text-good" : "text-bad"}`}>{fmtSigned(p.unrealizedPnlUsd)}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </div>

          <section aria-labelledby="events-title" className="mt-16 lg:mt-24">
            <h2 id="events-title" className="wide mb-6 text-[clamp(26px,3vw,42px)] leading-tight text-ink">Every event in {year.id}</h2>
            <EventsTable events={yearEvents} />
          </section>
        </div>
      </motion.div>
    </div>
  );
}

const STATUS = {
  ok: ["Read", "text-good"],
  empty: ["Nothing there", "text-ink-3"],
  error: ["Failed", "text-bad"],
  unverified: ["Unverified", "text-warn"],
  unsupported: ["Not supported", "text-ink-3"],
} as const;

function ProviderList({ dataset }: { dataset: WalletDataset }) {
  return (
    <ul className="mt-4">
      {dataset.providers.map((p) => (
        <li key={`${p.wallet ?? ""}|${p.provider}`} className="border-t border-line py-3">
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-[16px] font-semibold text-ink">
              {protocolById(p.protocol)?.name ?? (p.protocol === "mock" ? "Demo data" : p.provider)}
              {p.wallet && <span className="ml-2 text-[14px] font-normal text-ink-3">{shortAddr(p.wallet)}</span>}
            </span>
            <span className={`text-[14px] font-semibold ${STATUS[p.status][1]}`}>{STATUS[p.status][0]}</span>
          </div>
          <p className="text-[14px] leading-relaxed text-ink-3">
            {p.eventCount.toLocaleString()} events, {p.fromCache ? "from the last read" : `${p.requests} requests`}
            {p.message && <span className="block">{p.message}</span>}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** One download for the accountant: an .xlsx workbook that opens directly in Google Sheets. */
function SheetExport({ onDownload }: { onDownload: () => Promise<void> }) {
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const run = async () => {
    setState("busy");
    try {
      await onDownload();
      setState("idle");
    } catch {
      setState("error");
    }
  };
  return (
    <section className="rounded-[20px] bg-surface-2 p-6">
      <h2 className="semi text-[22px] text-ink">Report for your accountant</h2>
      <p className="mt-2 max-w-[56ch] text-[15px] leading-relaxed text-ink-2">
        One spreadsheet with a summary, the tax calculation, every transaction with its source link, and totals by market. It opens in Excel and Google Sheets.
      </p>
      <button onClick={run} disabled={state === "busy"} className="btn btn-main mt-5">{state === "busy" ? "Preparing spreadsheet…" : "Download spreadsheet"}</button>
      {state === "error" && <p role="alert" className="mt-3 text-[14px] font-medium text-bad">The spreadsheet could not be created. Try again.</p>}
    </section>
  );
}
