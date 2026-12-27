"use client";

import { useRef, useState } from "react";
import { parseCefiCsv, TEMPLATE_CSV } from "@/lib/cefi/csv";
import type { CefiUpload } from "@/lib/cefi/dataset";
import { PLANNED_EXCHANGES } from "@/lib/cefi/exchanges";
import type { CountryCode } from "@/lib/tax";
import { CountrySelect } from "./CountrySelect";

const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** CeFi mode: upload exchange exports (Gencaso CSV template). Files are read in the browser. */
export function CefiPanel({ country, onCountry, onSubmit }: { country: CountryCode; onCountry: (c: CountryCode) => void; onSubmit: (uploads: CefiUpload[]) => void }) {
  const [uploads, setUploads] = useState<CefiUpload[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const addFiles = async (files: FileList | File[]) => {
    setError(null);
    const next: CefiUpload[] = [];
    for (const f of Array.from(files)) {
      if (!/\.csv$/i.test(f.name)) {
        setError(`${f.name}: only .csv files are supported.`);
        continue;
      }
      if (f.size > MAX_FILE_BYTES) {
        setError(`${f.name}: files up to 10 MB.`);
        continue;
      }
      const parsed = parseCefiCsv(await f.text(), f.name);
      next.push({ fileName: f.name, ...parsed });
    }
    setUploads((u) => [...u.filter((x) => !next.some((n) => n.fileName === x.fileName)), ...next]);
  };

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([TEMPLATE_CSV], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "gencaso-cefi-template.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const usable = uploads.reduce((n, u) => n + u.events.length, 0);

  return (
    <div>
      <div className="p-2">
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void addFiles(e.dataTransfer.files);
          }}
          className={`flex min-h-24 w-full flex-col justify-center rounded-[14px] border-2 border-dashed px-4 py-4 text-left transition ${dragging ? "border-link bg-surface-2" : "border-line-strong hover:bg-surface-2"}`}
        >
          <span className="text-[17px] font-semibold text-ink">Drop your exchange CSV here, or choose a file</span>
          <span className="mt-1 text-[14px] text-ink-2">It is read in your browser. Only the dates are sent, to fetch exchange rates.</span>
        </button>
        <input ref={input} type="file" accept=".csv,text/csv" multiple hidden onChange={(e) => e.target.files && void addFiles(e.target.files)} />
      </div>

      {uploads.length > 0 && (
        <ul className="space-y-2 px-4 pb-3 text-[14px] sm:px-6">
          {uploads.map((u) => (
            <li key={u.fileName} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-semibold text-ink">{u.fileName}</span>
              <span className="text-ink-2">{u.events.length} of {u.rows} rows read{u.exchanges.length > 0 && ` from ${u.exchanges.join(", ")}`}</span>
              <button type="button" onClick={() => setUploads((x) => x.filter((y) => y.fileName !== u.fileName))} className="link" aria-label={`Remove ${u.fileName}`}>Remove</button>
              {u.issues.length > 0 && <span className="w-full text-warn" title={u.issues.map((i) => `line ${i.line}: ${i.message}`).join("\n")}>{u.issues.length} rows skipped. First: line {u.issues[0].line}, {u.issues[0].message}</span>}
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-2 border-t border-line p-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <CountrySelect value={country} onChange={onCountry} />
        <button type="button" disabled={!usable} onClick={() => onSubmit(uploads)} className="btn btn-main h-16 px-8 text-[17px] sm:w-[190px]">See the tax</button>
      </div>

      <div className="border-t border-line px-4 py-3 text-[14px] leading-relaxed text-ink-2 sm:px-6" aria-live="polite">
        {error && <p role="alert" className="font-medium text-bad">{error}</p>}
        <button type="button" onClick={downloadTemplate} className="link py-1 font-medium">Download the CSV template</button>
        <details className="mt-1">
          <summary className="cursor-pointer py-1">How to fill it in</summary>
          <p className="mt-1 max-w-[60ch]">
            Copy rows from your exchange&apos;s futures P&amp;L or transaction history: date, exchange, market, type (realized_pnl, funding, fee, deposit or withdrawal) and amount in USD. Direct import is planned for {PLANNED_EXCHANGES.join(", ")}.
          </p>
        </details>
      </div>
    </div>
  );
}
