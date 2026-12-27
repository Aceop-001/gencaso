"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MAX_RETURNS, parseAmount, parseRows, readWallets, startedYears, toCsv, TOLERANCE, verdict, type Verdict } from "@/lib/check";
import { readPatiently } from "@/lib/client/read";
import { saveFile } from "@/lib/client/save";
import { walletLabel, walletsOf } from "@/lib/engine/combine";
import type { WalletDataset } from "@/lib/engine/schema";
import { fmtMoney } from "@/lib/format";
import { datasetFingerprint } from "@/lib/reports";
import { calculateTax, jurisdiction, type CountryCode, type TaxProfile } from "@/lib/tax";
import { downloadWorkbook } from "@/lib/workbook";
import { CountrySelect } from "./CountrySelect";

type Basis = "taxable" | "tax";
interface Row {
  id: number;
  wallets: string;
  declared: string;
  error?: string;
}
type Read = { state: "waiting" | "reading" } | { state: "failed"; message: string } | { state: "done"; dataset: WalletDataset; complete: boolean; declared: number };

const VERDICT: Record<Verdict, { text: string; tone: string }> = {
  match: { text: "Matches", tone: "text-good" },
  "chain-higher": { text: "More on-chain", tone: "text-bad" },
  "declared-higher": { text: "More declared", tone: "text-warn" },
  incomplete: { text: "Can't compare yet", tone: "text-ink-2" },
};

/** Compare declared amounts with what the tax engine finds on-chain, for one return or a list. */
export function CheckReturns() {
  const nextId = useRef(1);
  const blank = (wallets = "", declared = ""): Row => ({ id: nextId.current++, wallets, declared });
  const [country, setCountry] = useState<CountryCode>("IN");
  const [yearId, setYearId] = useState<string>();
  const [traderType, setTraderType] = useState<TaxProfile["traderType"]>("individual");
  const [basis, setBasis] = useState<Basis>("taxable");
  const [rows, setRows] = useState<Row[]>([{ id: 0, wallets: "", declared: "" }]);
  const [reads, setReads] = useState<Record<number, Read>>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const run = useRef(0);
  useEffect(() => () => void run.current++, []);

  const [now] = useState(() => Date.now());
  const j = jurisdiction(country);
  const years = useMemo(() => startedYears(j, now), [j, now]);
  const year = years.find((y) => y.id === yearId) ?? years.find((y) => y.end <= now) ?? years[0];
  const local = (n: number) => fmtMoney(n, j.currency, j.locale, 0);

  const set = (id: number, patch: Partial<Row>) => {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch, error: undefined } : r)));
    // A changed row no longer matches its old result
    setReads((m) => Object.fromEntries(Object.entries(m).filter(([k]) => Number(k) !== id)));
  };
  const onPaste = (e: React.ClipboardEvent, row: Row) => {
    const text = e.clipboardData.getData("text");
    if (!/[\n\t]/.test(text.trim())) return;
    const pasted = parseRows(text);
    if (!pasted.length) return;
    e.preventDefault();
    const rest = rows.filter((r) => r.id !== row.id && (r.wallets || r.declared));
    const all = [...rest, ...pasted.map((p) => blank(p.wallets, p.declared))];
    setRows(all.slice(0, MAX_RETURNS));
    setReads({});
    setNote(all.length > MAX_RETURNS ? `Only the first ${MAX_RETURNS} returns were added.` : "");
  };

  const check = async (list = rows) => {
    const filled = list.filter((r) => r.wallets.trim() || r.declared.trim());
    const ready = (filled.length ? filled : list.slice(0, 1)).map((r) => {
      const w = readWallets(r.wallets);
      const declared = parseAmount(r.declared);
      return { ...r, addrs: "wallets" in w ? w.wallets : [], amount: declared, error: "error" in w ? w.error : declared === null ? "Enter the declared amount as a number. Use 0 if nothing was declared." : undefined };
    });
    setRows(ready.map(({ id, wallets, declared, error }) => ({ id, wallets, declared, error })));
    if (ready.some((r) => r.error)) return;
    const me = ++run.current;
    const stopped = () => run.current !== me;
    setBusy(true);
    setNote("");
    setReads(Object.fromEntries(ready.map((r) => [r.id, { state: "waiting" } as Read])));
    for (const r of ready) {
      const put = (v: Read) => !stopped() && setReads((m) => ({ ...m, [r.id]: v }));
      put({ state: "reading" });
      try {
        const { dataset, failed } = await readPatiently(r.addrs, stopped);
        put({ state: "done", dataset, declared: r.amount!, complete: !failed.length && !dataset.providers.some((p) => p.status === "error") });
      } catch (e) {
        put({ state: "failed", message: (e as Error).message });
      }
      if (stopped()) return;
    }
    setBusy(false);
  };
  const stop = () => {
    run.current++;
    setBusy(false);
    setReads((m) => Object.fromEntries(Object.entries(m).filter(([, v]) => v.state === "done" || v.state === "failed")));
  };
  const tryDemo = () => {
    const demo = [blank("demo", "0")];
    setRows(demo);
    void check(demo);
  };

  // Country, year and basis can change after reading: the same data is taxed again here
  const results = rows.flatMap((r) => {
    const read = reads[r.id];
    if (read?.state !== "done") return [];
    const profile: TaxProfile = { traderType, otherIncomeLocal: 0 };
    const result = calculateTax(read.dataset, country, year, profile);
    const found = basis === "tax" ? result.taxLocal : result.taxableLocal;
    const complete = read.complete && !result.missing.length;
    return [{ id: r.id, read, result, profile, found, declared: read.declared, complete, verdict: verdict(read.declared, found, complete) }];
  });

  const exportCsv = () =>
    saveFile(
      toCsv([
        ["Wallets", "Country", "Tax year", "Compared", "Currency", "Declared", "Found on-chain", "Difference", "Result", "Events in year", "Data notes", "Rules version", "Data fingerprint"],
        ...results.map((r) => [walletsOf(r.read.dataset).join(" "), j.name, year.id, basis === "tax" ? "Tax" : "Taxable amount", j.currency, r.declared, r.found, Math.round((r.found - r.declared) * 100) / 100, VERDICT[r.verdict].text, r.result.eventsInYear, r.read.dataset.dataWarnings.length, r.result.moduleVersion, datasetFingerprint(r.read.dataset)]),
      ]),
      `gencaso-check-${country}-${year.id.replace(/\W/g, "-")}.csv`,
      "text/csv",
    );

  const label = "mb-1.5 block text-[14px] font-semibold text-ink-2";
  return (
    <div>
      <form noValidate onSubmit={(e) => { e.preventDefault(); void check(); }}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div><span className={label}>Country</span><CountrySelect value={country} onChange={setCountry} size="sm" /></div>
          <label><span className={label}>Tax year</span><select value={year.id} onChange={(e) => setYearId(e.target.value)} className="field w-full">{years.map((y) => <option key={y.id} value={y.id}>{y.id}{y.end > now ? " (in progress)" : ""}</option>)}</select></label>
          <label><span className={label}>They trade as</span><select value={traderType} onChange={(e) => setTraderType(e.target.value as TaxProfile["traderType"])} className="field w-full"><option value="individual">An individual investor</option><option value="business">A business or trader</option></select></label>
          <label><span className={label}>Compare</span><select value={basis} onChange={(e) => setBasis(e.target.value as Basis)} className="field w-full"><option value="taxable">Taxable crypto income</option><option value="tax">Crypto tax</option></select></label>
        </div>

        <fieldset className="mt-9" disabled={busy}>
          <legend className="semi text-[22px] text-ink">Returns to check</legend>
          <p className="mt-1.5 max-w-[70ch] text-[15px] leading-snug text-ink-2">Up to {MAX_RETURNS}. To add many, copy two columns from a spreadsheet, wallet and declared amount, and paste them into the first box.</p>
          <ul className="mt-5 space-y-3">
            {rows.map((r, i) => (
              <li key={r.id}>
                <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_240px_44px]">
                  <input aria-label={`Return ${i + 1}: public wallet addresses`} aria-invalid={!!r.error} aria-describedby={r.error ? `row-${r.id}` : undefined} value={r.wallets} onChange={(e) => set(r.id, { wallets: e.target.value })} onPaste={(e) => onPaste(e, r)} placeholder="Public wallet address, or several with spaces" spellCheck={false} autoComplete="off" autoCapitalize="off" className="field w-full min-w-0" />
                  <input aria-label={`Return ${i + 1}: declared amount in ${j.currency}`} value={r.declared} onChange={(e) => set(r.id, { declared: e.target.value })} inputMode="decimal" autoComplete="off" placeholder={`Declared, in ${j.currency}`} className="field num w-full" />
                  {rows.length > 1 && <button type="button" aria-label={`Remove return ${i + 1}`} onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))} className="grid h-11 w-11 place-items-center rounded-full text-link hover:bg-surface-2"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></button>}
                </div>
                {r.error && <p id={`row-${r.id}`} role="alert" className="mt-1.5 text-[14px] font-medium text-bad">{r.error}</p>}
              </li>
            ))}
          </ul>
          {note && <p role="status" className="mt-3 text-[14px] text-warn">{note}</p>}
        </fieldset>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy} className="btn btn-main">{busy ? "Reading wallets…" : rows.length > 1 ? `Check ${rows.length} returns` : "Check this return"}</button>
          {busy ? <button type="button" onClick={stop} className="btn btn-line">Stop</button> : (
            <>
              {rows.length < MAX_RETURNS && <button type="button" onClick={() => setRows((rs) => [...rs, blank()])} className="btn btn-line">Add another</button>}
              <button type="button" onClick={tryDemo} className="link py-2 text-[15px] font-medium">Try it with made-up trades</button>
            </>
          )}
        </div>
      </form>

      {Object.keys(reads).length > 0 && (
        <section aria-labelledby="found-title" className="mt-14 sm:mt-20">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 id="found-title" className="wide text-[clamp(28px,3.6vw,52px)] leading-tight text-ink">What the chain shows</h2>
            {results.length > 0 && !busy && <button type="button" onClick={exportCsv} className="btn btn-line">Download results</button>}
          </div>
          <ul className="mt-6" aria-live="polite">
            {rows.map((r, i) => {
              const read = reads[r.id];
              if (!read) return null;
              if (read.state !== "done")
                return <li key={r.id} className="border-t border-line py-6 text-[16px] text-ink-2">Return {i + 1}: {read.state === "failed" ? <span className="text-bad">{read.message}</span> : read.state === "waiting" ? "waiting its turn" : "reading. A busy wallet can take a minute."}</li>;
              return <Finding key={r.id} item={results.find((x) => x.id === r.id)!} n={i + 1} local={local} basis={basis} onDownload={(x) => downloadWorkbook(x.read.dataset, x.result, x.profile, j)} />;
            })}
          </ul>
          <p className="mt-6 max-w-[74ch] text-[14px] leading-relaxed text-ink-3">Amounts within {TOLERANCE * 100}% count as a match, because prices and exchange rates differ between tools. Other income is taken as zero, which can change the tax in countries with income bands.</p>
        </section>
      )}
    </div>
  );
}

interface Item {
  read: Extract<Read, { state: "done" }>;
  result: ReturnType<typeof calculateTax>;
  profile: TaxProfile;
  found: number;
  declared: number;
  complete: boolean;
  verdict: Verdict;
}

function Finding({ item, n, local, basis, onDownload }: { item: Item; n: number; local: (n: number) => string; basis: Basis; onDownload: (i: Item) => Promise<void> }) {
  const [failed, setFailed] = useState(false);
  const { dataset } = item.read;
  const v = VERDICT[item.verdict];
  const gap = item.found - item.declared;
  const top = Math.max(1, item.found, item.declared);
  const bar = (name: string, value: number, fill: string) => (
    <div className="grid grid-cols-[92px_minmax(0,1fr)] items-center gap-3">
      <span className="text-[14px] text-ink-2">{name}</span>
      <span className="flex items-center gap-3"><span aria-hidden className={`h-7 shrink-0 rounded-[8px] ${fill}`} style={{ width: `max(3px, ${(value / top) * 62}%)` }} /><span className="num whitespace-nowrap text-[15px] font-semibold text-ink">{local(value)}</span></span>
    </div>
  );
  return (
    <li className="grid gap-x-12 gap-y-5 border-t border-line py-7 lg:grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)]">
      <div>
        <p className="text-[15px] text-ink-2">Return {n}, {walletLabel(dataset)}{dataset.isDemo && " (made-up trades)"}</p>
        <p className={`semi mt-1 text-[26px] leading-tight ${v.tone}`}>{v.text}</p>
        <p className="mt-1.5 text-[15px] leading-snug text-ink-2">
          {item.verdict === "incomplete" ? "Some sources or exchange rates were missing, so this total may be too low. Check it again later." : item.verdict === "match" ? "The two amounts agree." : `${local(Math.abs(gap))} ${gap > 0 ? "more found on-chain than declared." : "more declared than found. They may use exchanges or wallets not listed here."}`}
        </p>
      </div>
      <div>
        <div className="space-y-2.5" role="group" aria-label={basis === "tax" ? "Crypto tax" : "Taxable crypto income"}>{bar("Declared", item.declared, "bg-line-strong")}{bar("On-chain", item.found, "bg-action")}</div>
        <p className="mt-4 text-[14px] leading-relaxed text-ink-3">{item.result.eventsInYear.toLocaleString()} events in the year. {dataset.dataWarnings.length ? `${dataset.dataWarnings.length} data ${dataset.dataWarnings.length === 1 ? "note" : "notes"}, listed in the spreadsheet. ` : ""}Data fingerprint {datasetFingerprint(dataset)}.</p>
        <button type="button" onClick={() => onDownload(item).then(() => setFailed(false), () => setFailed(true))} className="btn btn-line mt-4">Download every transaction</button>
        {failed && <p role="alert" className="mt-2 text-[14px] text-bad">The spreadsheet could not be created. Try again.</p>}
      </div>
    </li>
  );
}
