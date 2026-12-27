"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { readReply } from "@/lib/client/direct";
import { ago, type NewsItem, type NewsReply } from "@/lib/news";
import type { CountryCode } from "@/lib/tax";
import { Flag } from "./Flag";
import { countryName } from "./TaxBloom";

const EVERY_MS = 5 * 60_000;

/** Headlines, read again every five minutes while the page is on screen. */
function useNews(ready: boolean) {
  const [reply, setReply] = useState<NewsReply | null>(null);
  const [failed, setFailed] = useState(false);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const [now, setNow] = useState(0);
  const known = useRef<Set<string> | null>(null);
  const last = useRef(0);

  useEffect(() => {
    if (!ready) return;
    let gone = false;
    const load = async () => {
      if (document.hidden || Date.now() - last.current < EVERY_MS - 5_000) return;
      last.current = Date.now();
      try {
        const r = await readReply<NewsReply>(await fetch("/api/news"));
        if (gone) return;
        const before = known.current;
        if (before) setFresh((f) => new Set([...f, ...r.items.filter((i) => !before.has(i.url)).map((i) => i.url)]));
        known.current = new Set([...(before ?? []), ...r.items.map((i) => i.url)]);
        setReply(r);
        setFailed(false);
      } catch {
        if (!gone) setFailed(true);
      }
      if (!gone) setNow(Date.now());
    };
    void load();
    const poll = setInterval(load, EVERY_MS);
    const clock = setInterval(() => setNow(Date.now()), 30_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      gone = true;
      last.current = 0;
      clearInterval(poll);
      clearInterval(clock);
      document.removeEventListener("visibilitychange", load);
    };
  }, [ready]);
  return { reply, failed, fresh, now };
}

function Status({ reply, failed, now }: { reply: NewsReply | null; failed: boolean; now: number }) {
  const down = reply?.sources.filter((s) => !s.ok).map((s) => s.name) ?? [];
  return (
    <p role="status" className="text-[15px] text-ink-2">
      {failed ? (reply ? `The last check failed. These headlines are from ${ago(reply.checkedAt, now)}.` : "Headlines didn't load. We'll try again in five minutes, or reload the page.") : reply ? `Checked ${ago(reply.checkedAt, now)}. Checks again every five minutes.` : "Reading the news feeds…"}
      {down.length > 0 && ` Not answering right now: ${down.join(", ")}.`}
    </p>
  );
}

function Headline({ item, now, fresh, lead }: { item: NewsItem; now: number; fresh: boolean; lead?: boolean }) {
  return (
    <a href={item.url} target="_blank" rel="noopener noreferrer" className="group block py-5">
      <span className={`block text-balance text-ink underline-offset-4 group-hover:underline ${lead ? "wide text-[clamp(28px,3.6vw,54px)] leading-[1.02]" : "text-[clamp(18px,1.5vw,21px)] font-semibold leading-snug"}`}>{item.title}</span>
      <span className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-ink-2 ${lead ? "mt-4" : "mt-1.5"}`}>
        {fresh && <span className="rounded-full bg-action px-2 py-0.5 font-semibold text-on-action">New</span>}
        {item.countries.map((c) => <span key={c} title={countryName(c)}><Flag code={c} size={18} /><span className="sr-only">{countryName(c)}</span></span>)}
        <span className={item.official ? "font-semibold text-ink" : undefined}>{item.source}</span>
        <time dateTime={new Date(item.at).toISOString()}>{ago(item.at, now)}</time>
      </span>
    </a>
  );
}

/** Homepage: the latest few, loaded when someone scrolls near. */
export function NewsTeaser() {
  const root = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setNear(true), io.disconnect()), { rootMargin: "600px 0px" });
    if (root.current) io.observe(root.current);
    return () => io.disconnect();
  }, []);
  const { reply, failed, fresh, now } = useNews(near);
  return (
    <section ref={root} aria-labelledby="news-title" className="relative z-10 mx-auto max-w-[1320px] px-4 pt-28 sm:px-8 sm:pt-44">
      <h2 id="news-title" className="wide max-w-[16ch] text-[clamp(34px,5vw,76px)] leading-[0.98] text-white">Tax rules keep moving</h2>
      <div className="mt-5"><Status reply={reply} failed={failed} now={now} /></div>
      <ul className="mt-8 min-h-[380px] border-t border-line">
        {reply?.items.slice(0, 5).map((i) => <li key={i.url} className="border-b border-line"><Headline item={i} now={now} fresh={fresh.has(i.url)} /></li>)}
      </ul>
      <Link href="/news" className="btn btn-line mt-8">See all tax news</Link>
    </section>
  );
}

type Filter = "all" | "official" | CountryCode;

export function NewsFeed() {
  const { reply, failed, fresh, now } = useNews(true);
  const [filter, setFilter] = useState<Filter>("all");
  const [shown, setShown] = useState(15);

  const countries = useMemo(() => {
    const n = new Map<CountryCode, number>();
    for (const i of reply?.items ?? []) for (const c of i.countries) n.set(c, (n.get(c) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  }, [reply]);
  const items = reply?.items.filter((i) => filter === "all" || (filter === "official" ? i.official : i.countries.includes(filter))) ?? [];
  const pick = (f: Filter) => {
    setFilter(f);
    setShown(15);
  };
  const chip = (f: Filter, label: React.ReactNode) => (
    <button key={f} type="button" aria-pressed={filter === f} onClick={() => pick(f)} className="flex h-11 items-center gap-2 rounded-full border-[1.5px] border-line px-4 text-[15px] font-medium text-ink transition-colors hover:border-line-strong aria-pressed:border-transparent aria-pressed:bg-action aria-pressed:text-on-action">{label}</button>
  );

  return (
    <div>
      <Status reply={reply} failed={failed} now={now} />
      {reply && (
        <div role="group" aria-label="Filter headlines" className="mt-5 flex flex-wrap gap-2">
          {chip("all", "Everything")}
          {chip("official", "From governments")}
          {countries.map((c) => chip(c, <><Flag code={c} size={18} />{countryName(c)}</>))}
        </div>
      )}
      <ul className="mt-6 min-h-[60vh]">
        {items.slice(0, shown).map((i, k) => <li key={i.url} className="border-b border-line"><Headline item={i} now={now} fresh={fresh.has(i.url)} lead={k === 0} /></li>)}
      </ul>
      {items.length > shown && <button type="button" onClick={() => setShown((n) => n + 15)} className="btn btn-line mt-8">Show more</button>}
    </div>
  );
}
