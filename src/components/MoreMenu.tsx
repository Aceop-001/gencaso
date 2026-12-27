"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { ROADMAP_ITEMS } from "./ComingSoon";
import { SITE_LINKS } from "./NavLinks";

/** The header's ⋯ button: a small panel with what Gencaso builds next, plus links to the other pages. */
export function MoreMenu() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-label="More: pages and what's coming"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={`grid h-11 w-11 place-items-center rounded-full text-white transition-colors hover:bg-white/15 ${open ? "bg-white/15" : ""}`}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden fill="currentColor">
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>

      {open && (
        <div
          id={id}
          role="dialog"
          aria-label="Coming soon"
          className="sheet absolute right-0 top-14 z-50 w-[min(400px,calc(100vw-32px))] origin-top-right overflow-hidden rounded-[20px] shadow-[0_40px_90px_-20px_rgba(4,8,60,.7)]"
        >
          <div className="px-5 pb-1 pt-5">
            <h2 className="semi text-xl text-ink">Coming soon</h2>
            <p className="mt-1 text-[14px] text-ink-2">Planned, not live yet.</p>
          </div>
          <ul className="max-h-[min(440px,65vh)] space-y-1 overflow-y-auto p-2">
            {ROADMAP_ITEMS.map((it) => (
              <li key={it.title} className="flex gap-3 px-3 py-2.5">
                <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0 text-link">{it.icon}</svg>
                <span>
                  <span className="block text-[15px] font-semibold text-ink">{it.title}</span>
                  <span className="mt-0.5 block text-[14px] leading-snug text-ink-2">{it.body}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="flex gap-5 border-t border-line px-5 py-4 text-[15px]">
            {SITE_LINKS.map((l) => <Link key={l.href} href={l.href} className="link" onClick={() => setOpen(false)}>{l.label}</Link>)}
            <Link href="/legal" className="link" onClick={() => setOpen(false)}>Legal</Link>
          </div>
        </div>
      )}
    </div>
  );
}
