"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { SITE_LINKS } from "./NavLinks";

/** The header's ⋯ button on phones, where the page links don't fit. */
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
    <div ref={root} className="relative md:hidden">
      <button
        ref={button}
        type="button"
        aria-label="Pages"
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
          aria-label="Pages"
          className="sheet absolute right-0 top-14 z-50 w-[min(280px,calc(100vw-32px))] origin-top-right overflow-hidden rounded-[20px] p-2 shadow-[0_40px_90px_-20px_rgba(4,8,60,.7)]"
        >
          {[...SITE_LINKS, { href: "/legal", label: "Legal" }].map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="block rounded-[12px] px-4 py-3 text-[17px] font-semibold text-ink hover:bg-surface-2">{l.label}</Link>
          ))}
        </div>
      )}
    </div>
  );
}
