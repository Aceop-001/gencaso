import type { CSSProperties } from "react";
import { JURISDICTIONS } from "@/lib/tax";
import { TAX_MONEY, type Money } from "@/lib/taxStats";
import { Flag } from "./Flag";
import { BELL, BELL_INNER, HIGHLIGHT, RIM, TENTACLES } from "./Logo";

export const countryName = (code: string) => JURISDICTIONS.find((j) => j.code === code)!.name;

const LOOK: Record<Money["kind"], { skin: string; rim: string; text: string }> = {
  collected: { skin: "#ff9ccf", rim: "#ffe0ee", text: "Tax collected" },
  audits: { skin: "#ffe36b", rim: "#fff6c9", text: "Billed after audits" },
};

/** One jellyfish. Its strands fade out below, so only the bell's width carries the figure. */
function Jelly({ kind, seconds }: { kind: Money["kind"]; seconds: number }) {
  const { skin, rim } = LOOK[kind];
  return (
    <svg viewBox="8 4 48 58" aria-hidden className="block w-full" overflow="visible" style={{ "--jelly-period": `${seconds}s` } as CSSProperties}>
      <defs>
        <linearGradient id={`skin-${kind}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={skin} stopOpacity=".95" /><stop offset="1" stopColor={skin} stopOpacity=".5" /></linearGradient>
        <linearGradient id={`strand-${kind}`} gradientUnits="userSpaceOnUse" x1="0" y1="32" x2="0" y2="60"><stop offset="0" stopColor={rim} /><stop offset="1" stopColor={skin} stopOpacity="0" /></linearGradient>
      </defs>
      <g className="jelly-sway" fill="none" stroke={`url(#strand-${kind})`} strokeWidth=".7" strokeLinecap="round">
        {TENTACLES.map((d) => <path key={d} d={d} />)}
        <path d="M21 33C23 38 18 42 21 46S23 50 20 54M28.5 33C31 38 26 43 28.5 48S31 53 28 57M35.7 33C38 38 33 43 35.7 48S38 52 35 56M43 33C45 37 40.5 41 43 45S45 49 42 52" />
      </g>
      <g className="jelly-pulse">
        <path d={BELL} fill={`url(#skin-${kind})`} stroke={rim} strokeWidth=".7" strokeLinejoin="round" />
        <path d={BELL_INNER} fill="#fff" fillOpacity=".2" />
        <path d="M32 7C25 13 21.5 21 20.5 31M32 7C39 13 42.5 21 43.5 31M32 7V31" fill="none" stroke={rim} strokeOpacity=".5" strokeWidth=".5" />
        <path d={RIM} fill="none" stroke={rim} strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
        <path d={HIGHLIGHT} fill="none" stroke="#fff" strokeOpacity=".9" strokeWidth=".9" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/** Tax money by country: the area of each bell is the amount in dollars. */
export function TaxBloom() {
  const max = TAX_MONEY[0].usd;
  return (
    <ul className="flex flex-col gap-10 lg:flex-row lg:items-end lg:justify-between lg:gap-5">
      {TAX_MONEY.map((m) => {
        const scale = Math.sqrt(m.usd / max); // width, so that area follows the amount
        return (
          <li key={m.code} className="flex items-center gap-5 lg:block lg:w-[max(168px,calc(var(--s)*min(19vw,262px)))]" style={{ "--s": scale } as CSSProperties}>
            <div className="flex w-[38vw] max-w-[190px] shrink-0 justify-center lg:w-auto lg:max-w-none lg:justify-start">
              <div className="w-[calc(var(--s)*min(38vw,190px))] lg:w-[calc(var(--s)*min(19vw,262px))]"><Jelly kind={m.kind} seconds={3 + scale * 3} /></div>
            </div>
            <div className="min-w-0 lg:mt-6 lg:min-h-[212px]">
              <p className="wide text-[clamp(28px,3vw,44px)] leading-none text-white">${(m.usd / 1e6).toFixed(1)}M</p>
              <p className="mt-2.5 flex items-center gap-2 text-[17px] font-semibold text-white"><Flag code={m.code} size={20} />{countryName(m.code)}</p>
              <p className="mt-1.5 text-[14px] font-semibold" style={{ color: LOOK[m.kind].skin }}>{LOOK[m.kind].text}</p>
              <p className="mt-0.5 max-w-[30ch] text-[14px] leading-snug text-ink-2">{m.local}. {m.what}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
