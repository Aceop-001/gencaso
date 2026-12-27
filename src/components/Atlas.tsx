"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { fetchRates } from "@/lib/client/direct";
import { COUNTRY_DOCS } from "@/lib/docsCountries";
import { compareCountries, comparisonEvents } from "@/lib/compare";
import { summarize } from "@/lib/engine/summary";
import { fmtMoney } from "@/lib/format";
import { JURISDICTIONS, type CountryCode } from "@/lib/tax";
import { Flag } from "./Flag";
import { setOcean } from "./ocean/state";

async function loadTaxes(): Promise<Map<CountryCode, number>> {
  const events = comparisonEvents();
  return compareCountries(events, await fetchRates(events.map((e) => e.timestamp)), Date.now());
}
const trader = summarize(comparisonEvents());
const usd = (n: number) => fmtMoney(Math.abs(n), "USD", "en-US", 0);

/**
 * One wallet under every country's rules. As the list scrolls, the row in the middle of the screen
 * turns the jellyfish's bell to that country. Choosing a row sets the country in the form.
 */
export function Atlas({ country, onPick }: { country: CountryCode; onPick: (c: CountryCode) => void }) {
  const root = useRef<HTMLElement>(null);
  const [taxes, setTaxes] = useState<Map<CountryCode, number> | null>(null);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState<CountryCode | null>(null);

  // Worked out only when someone scrolls near it
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        loadTaxes().then(setTaxes, () => setFailed(true));
      },
      { rootMargin: "600px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const rows = useMemo(() => [...JURISDICTIONS].sort((a, b) => (taxes ? (taxes.get(b.code) ?? -1) - (taxes.get(a.code) ?? -1) : 0) || a.name.localeCompare(b.name)), [taxes]);
  const max = taxes ? Math.max(1, ...taxes.values()) : 1;

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive((e.target as HTMLElement).dataset.code as CountryCode);
      },
      { rootMargin: "-49% 0px -49% 0px" },
    );
    el.querySelectorAll("[data-code]").forEach((r) => io.observe(r));
    const edge = new IntersectionObserver(([e]) => !e.isIntersecting && setActive(null), { rootMargin: "-49% 0px -49% 0px" });
    edge.observe(el);
    return () => {
      io.disconnect();
      edge.disconnect();
    };
  }, [rows]);

  useEffect(() => setOcean({ country: active ?? country }), [active, country]);

  return (
    <section ref={root} aria-labelledby="atlas-title" className="relative z-10 mx-auto max-w-[1320px] px-4 pt-24 sm:px-8 sm:pt-36">
      <h2 id="atlas-title" className="wide max-w-[16ch] text-[clamp(34px,5vw,76px)] leading-[0.98] text-white">Same trades, {JURISDICTIONS.length} tax bills</h2>
      <p className="mt-5 max-w-[56ch] text-[17px] leading-relaxed text-ink-2">
        From July to December 2025 a made-up trader wins {usd(trader.prediction.net)} on prediction markets, loses {usd(trader.perp.net)} on perps and collects {usd(trader.rewards)} in rewards. This is the tax on that as an individual with no other income. Choose a country to use its rules on your own wallet.
      </p>
      {failed && <p role="status" className="mt-4 text-[15px] text-warn">Exchange rates didn&apos;t load, so the amounts are hidden. The rules below are still right.</p>}

      <div className="relative mt-10 grid lg:mt-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,.82fr)] lg:gap-16">
        <ul>
          {rows.map((j) => {
            const tax = taxes?.get(j.code);
            const on = active === j.code;
            return (
              <li key={j.code} data-code={j.code} className="border-b border-line">
                <button type="button" onClick={() => onPick(j.code)} onPointerEnter={(e) => e.pointerType === "mouse" && setActive(j.code)} onFocus={() => setActive(j.code)} className="block w-full py-4 text-left" aria-label={`Use ${j.name}'s rules${tax !== undefined ? `. Example tax ${fmtMoney(tax)}` : ""}`}>
                  <span className="flex items-baseline gap-3">
                    <span className="self-center"><Flag code={j.code} size={24} /></span>
                    <span className="min-w-0 flex-1 text-[clamp(19px,2.1vw,30px)] leading-tight text-white transition-all duration-500" style={{ fontStretch: on ? "122%" : "95%", fontWeight: on ? 750 : 500 }}>{j.name}</span>
                    <span className="text-[clamp(17px,1.7vw,24px)] font-semibold text-white">{tax !== undefined ? fmtMoney(tax, "USD", "en-US", 0) : taxes || failed ? "n/a" : ""}</span>
                  </span>
                  <span className="mt-2 block h-[5px]" aria-hidden>
                    <span className="block h-full origin-left rounded-full transition-[transform,background-color] duration-700 ease-out" style={{ transform: `scaleX(${tax !== undefined ? Math.max(tax / max, 0.004) : 0})`, backgroundColor: on ? "#ffe36b" : "#ffa3d0" }} />
                  </span>
                  <span className="mt-2 block text-[14px] leading-snug text-ink-2">Perps: {COUNTRY_DOCS[j.code].perps}. Prediction markets: {COUNTRY_DOCS[j.code].prediction}.</span>
                </button>
              </li>
            );
          })}
        </ul>
        {/* Berth for the jellyfish: beside the list on a wide screen, faint behind it on a phone */}
        <div aria-hidden className="pointer-events-none absolute inset-0 lg:static">
          <div className="sticky top-[26vh] flex justify-center lg:top-[22vh]">
            <div data-medusa="" className="hidden aspect-square w-[min(27vw,46vh)] lg:block" />
            <div data-medusa="" data-dim="0.22" className="aspect-square w-[78vw] max-w-[420px] lg:hidden" />
          </div>
        </div>
      </div>
    </section>
  );
}
