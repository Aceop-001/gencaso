"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useId, useRef, useState } from "react";
import { JURISDICTIONS, type CountryCode } from "@/lib/tax";
import { Flag } from "./Flag";

/** Flag-based country selector: accessible listbox with full keyboard support. */
export function CountrySelect({
  value,
  onChange,
  size = "lg",
}: {
  value: CountryCode;
  onChange: (c: CountryCode) => void;
  size?: "lg" | "sm";
}) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();
  const current = JURISDICTIONS.find((j) => j.code === value)!;

  useEffect(() => {
    if (!open) return;
    setHi(JURISDICTIONS.findIndex((j) => j.code === value));
    const close = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open, value]);

  // Keep the keyboard-highlighted option visible in the scrolling list
  useEffect(() => {
    if (open) document.getElementById(`${id}-${JURISDICTIONS[hi]?.code}`)?.scrollIntoView({ block: "nearest" });
  }, [open, hi, id]);

  const pick = (i: number) => {
    onChange(JURISDICTIONS[i].code);
    setOpen(false);
    btn.current?.focus();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setOpen(true);
      return;
    }
    if (!open) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => (h + 1) % JURISDICTIONS.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => (h - 1 + JURISDICTIONS.length) % JURISDICTIONS.length); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(hi); }
    else if (e.key === "Escape" || e.key === "Tab") setOpen(false);
  };

  const lg = size === "lg";
  return (
    <div ref={root} className="relative" onKeyDown={onKey}>
      <button
        ref={btn}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-label={`Tax country: ${current.name}`}
        onClick={() => setOpen((o) => !o)}
        className={`flex w-full items-center gap-3 rounded-[12px] text-left transition-colors ${lg ? "h-16 px-4 hover:bg-surface-2" : "field"}`}
      >
        <Flag code={current.code} size={lg ? 28 : 22} />
        <span className="min-w-0 flex-1">
          <span className={`block truncate font-semibold text-ink ${lg ? "text-[17px]" : "text-[15px]"}`}>{current.name}</span>
          {lg && <span className="block text-[13px] text-ink-2">Tax rules, in {current.currency}</span>}
        </span>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden className={`text-ink-3 transition ${open ? "rotate-180" : ""}`}>
          <path d="M3 5l4 4 4-4" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </svg>
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            id={`${id}-list`}
            role="listbox"
            aria-activedescendant={`${id}-${JURISDICTIONS[hi]?.code}`}
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.2, 0.8, 0.2, 1] }}
            className="absolute left-0 z-50 mt-2 max-h-[min(52vh,400px)] w-full min-w-[250px] overflow-y-auto rounded-[16px] border border-line-strong bg-surface-solid p-1.5 shadow-[0_30px_60px_-20px_rgba(6,12,80,.55)]"
          >
            {JURISDICTIONS.map((j, i) => (
              <li
                key={j.code}
                id={`${id}-${j.code}`}
                role="option"
                aria-selected={j.code === value}
                onMouseEnter={() => setHi(i)}
                onClick={() => pick(i)}
                className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-3 text-[15px] ${i === hi ? "bg-surface-2 text-ink" : "text-ink-2"} ${j.code === value ? "font-semibold" : ""}`}
              >
                <Flag code={j.code} />
                <span className="flex-1">{j.name}</span>
                <span className="text-[13px] text-ink-3">{j.currency}</span>
                {j.code === value && <svg width="14" height="14" viewBox="0 0 10 10" aria-hidden className="text-link"><path d="M1.5 5.4l2.3 2.3 4.7-5" stroke="currentColor" strokeWidth="1.8" fill="none" /></svg>}
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
