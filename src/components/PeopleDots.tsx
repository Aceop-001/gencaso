"use client";

import { useEffect, useRef } from "react";
import { TAX_PEOPLE, type People } from "@/lib/taxStats";
import { Flag } from "./Flag";
import { countryName } from "./TaxBloom";

const PER_DOT = 1_000;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const UNFURL_MS = 2_400;

/** A disc of dots packed like a sunflower: equal area per dot, so discs compare by size. */
function Disc({ person, step }: { person: People; step: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const n = Math.round(person.count / PER_DOT);
  const size = Math.ceil(2 * (step * Math.sqrt(n) + 3));

  useEffect(() => {
    const el = ref.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = el.height = size * dpr;
    ctx.scale(dpr, dpr);
    let frame = 0;
    let start = 0;
    const draw = (t: number) => {
      ctx.clearRect(0, 0, size, size);
      for (let i = 0; i < n; i++) {
        // The middle settles first and the rim last, turning as it opens
        const p = Math.min(1, Math.max(0, t * 1.6 - (i / n) * 0.6));
        const e = 1 - (1 - p) ** 4;
        const a = i * GOLDEN + (1 - e) * 2.2;
        const r = step * Math.sqrt(i + 0.5) * e;
        ctx.globalAlpha = e;
        ctx.fillStyle = i % 9 === 0 ? "#ffa3d0" : "#ffffff";
        ctx.beginPath();
        ctx.arc(size / 2 + r * Math.cos(a), size / 2 + r * Math.sin(a), step * 0.36, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      draw(1);
      return;
    }
    const tick = (now: number) => {
      start ||= now;
      const t = Math.min(1, (now - start) / UNFURL_MS);
      draw(t);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      frame = requestAnimationFrame(tick);
    }, { threshold: 0.15 });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [n, size, step]);

  return <canvas ref={ref} aria-hidden className="block max-w-full" style={{ width: size, height: size }} />;
}

function Label({ p }: { p: People }) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-2 text-[17px] font-semibold text-white"><Flag code={p.code} size={20} />{countryName(p.code)}</p>
      <p className="wide mt-1.5 text-[clamp(28px,3vw,44px)] leading-none text-white">{p.shown}</p>
      <p className="mt-2 max-w-[34ch] text-[15px] leading-snug text-ink-2">{p.counts}</p>
    </div>
  );
}

/** How many people report crypto to the tax office: one dot is a thousand people. */
export function PeopleDots() {
  const [first, ...rest] = TAX_PEOPLE;
  return (
    <div className="grid items-start gap-12 lg:grid-cols-[auto_minmax(0,1fr)] lg:gap-20">
      <div className="flex flex-col gap-6">
        {/* The same dot spacing throughout, smaller on phones so the largest disc fits */}
        <div className="sm:hidden"><Disc person={first} step={3.1} /></div>
        <div className="hidden shrink-0 sm:block"><Disc person={first} step={4.5} /></div>
        <Label p={first} />
      </div>
      <ul className="space-y-10 lg:pt-6">
        {rest.map((p) => (
          <li key={p.code} className="flex items-center gap-6">
            <div className="flex w-[170px] shrink-0 justify-center sm:hidden"><Disc person={p} step={3.1} /></div>
            <div className="hidden w-[244px] shrink-0 justify-center sm:flex"><Disc person={p} step={4.5} /></div>
            <Label p={p} />
          </li>
        ))}
      </ul>
    </div>
  );
}
