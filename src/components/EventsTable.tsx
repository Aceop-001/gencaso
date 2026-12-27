"use client";

import { useMemo, useState } from "react";
import type { FinancialEvent } from "@/lib/engine/schema";
import { fmtDate, fmtMoney, fmtSigned } from "@/lib/format";
import { eventLinks } from "@/lib/links";
import { protocolById } from "@/lib/registry";
import { ProtocolLogo } from "./ProtocolLogo";

const PAGE = 20;
const FILTERS = [
  { id: "all", label: "All" },
  { id: "perp", label: "Perps" },
  { id: "prediction", label: "Prediction" },
  { id: "nft", label: "NFTs" },
  { id: "closing", label: "Realized" },
  { id: "funding", label: "Funding" },
  { id: "account", label: "Account" },
] as const;

const VER_STYLE: Record<string, string> = {
  verified: "text-good",
  estimated: "text-warn",
  mock: "text-ink-3",
  missing: "text-bad",
  unsupported: "text-ink-3",
};
const VER_LABEL: Record<string, string> = { mock: "made up" };

export function EventsTable({ events }: { events: readonly FinancialEvent[] }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [page, setPage] = useState(0);
  const rows = useMemo(() => {
    const f = events.filter((e) => {
      if (filter === "all") return true;
      if (filter === "closing") return e.realizedPnlUsd !== 0;
      if (filter === "funding") return e.type === "FUNDING";
      return e.category === filter;
    });
    return [...f].reverse();
  }, [events, filter]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const view = rows.slice(page * PAGE, page * PAGE + PAGE);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter events">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            role="tab"
            aria-selected={filter === f.id}
            onClick={() => { setFilter(f.id); setPage(0); }}
            className={`h-11 rounded-full px-4 text-[15px] font-medium transition-colors ${filter === f.id ? "bg-ink text-white" : "text-ink-2 hover:bg-surface-2"}`}
          >
            {f.label}
          </button>
        ))}
        <span className="ml-auto text-[15px] text-ink-3">{rows.length.toLocaleString()} events</span>
      </div>
      <div className="overflow-x-auto rounded-[16px] border border-line bg-surface">
        <table className="w-full min-w-[980px] text-left text-[14px]">
          <thead className="border-b border-line text-ink-2">
            <tr>
              <th className="px-4 py-3 font-semibold">Time (UTC)</th>
              <th className="px-4 py-3 font-semibold">Type</th>
              <th className="px-4 py-3 font-semibold">Asset / market</th>
              <th className="px-4 py-3 text-right font-semibold">Qty</th>
              <th className="px-4 py-3 text-right font-semibold">Price</th>
              <th className="px-4 py-3 text-right font-semibold">Realized</th>
              <th className="px-4 py-3 text-right font-semibold">Fee</th>
              <th className="px-4 py-3 text-right font-semibold">Funding / amt</th>
              <th className="px-4 py-3 font-semibold">Data</th>
              <th className="px-4 py-3 font-semibold">Source</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {view.map((e) => (
              <tr key={`${e.account}|${e.id}`} className="hover:bg-surface-2/60">
                <td className="num whitespace-nowrap px-4 py-2.5 text-ink-3">{fmtDate(e.timestamp)}</td>
                <td className="whitespace-nowrap px-4 py-2.5 text-ink-2">{e.type.replace(/_/g, " ").toLowerCase()}</td>
                <td className="max-w-[260px] truncate px-4 py-2.5 text-ink" title={e.market?.name ?? e.asset}>
                  {e.market ? <><span className="text-ink-2">{e.market.outcome}: </span>{e.market.name}</> : e.asset}
                </td>
                <td className="num px-4 py-2.5 text-right text-ink-2">{e.quantity.toLocaleString(undefined, { maximumFractionDigits: 4 })}</td>
                <td className="num px-4 py-2.5 text-right text-ink-2">{e.price !== undefined ? e.price.toLocaleString(undefined, { maximumFractionDigits: 4 }) : ""}</td>
                <td className={`num px-4 py-2.5 text-right ${e.realizedPnlUsd > 0 ? "text-good" : e.realizedPnlUsd < 0 ? "text-bad" : "text-ink-3"}`}>{e.realizedPnlUsd ? fmtSigned(e.realizedPnlUsd) : ""}</td>
                <td className="num px-4 py-2.5 text-right text-ink-3">{e.feeUsd ? fmtMoney(e.feeUsd) : ""}</td>
                <td className="num px-4 py-2.5 text-right text-ink-2">{e.fundingUsd ? fmtSigned(e.fundingUsd) : e.amountUsd ? fmtMoney(e.amountUsd) : ""}</td>
                <td className="px-4 py-2.5">
                  <span className={`font-medium ${VER_STYLE[e.verification]}`} title={`From ${e.source}, confidence ${(e.confidence * 100).toFixed(0)}%${e.notes ? `. ${e.notes}` : ""}`}>
                    {VER_LABEL[e.verification] ?? e.verification}
                  </span>
                </td>
                <td className="whitespace-nowrap px-4 py-2.5">
                  {e.protocol === "mock" ? (
                    <span className="text-ink-3" title="Demo data has no real transaction">none</span>
                  ) : (
                    <span className="inline-flex items-center gap-2" title={protocolById(e.protocol)?.name ?? e.protocol}>
                      <ProtocolLogo protocol={e.protocol} />
                      {eventLinks(e).length ? (
                        eventLinks(e).map((l) => (
                          <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className="link">
                            {l.label}
                          </a>
                        ))
                      ) : (
                        <span className="text-ink-3" title="No on-chain transaction for this event (e.g. funding, an internal fill, or an exchange without per-trade explorer links)">
                          {protocolById(e.protocol)?.name ?? e.protocol}
                        </span>
                      )}
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {!view.length && (
              <tr><td colSpan={10} className="px-4 py-10 text-center text-ink-3">No events for this filter in the selected tax year.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-3 text-[15px] text-ink-2">
          <button disabled={page === 0} onClick={() => setPage((p) => p - 1)} className="btn btn-line">Newer</button>
          <span>{page + 1} of {pages}</span>
          <button disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)} className="btn btn-line">Older</button>
        </div>
      )}
    </div>
  );
}
