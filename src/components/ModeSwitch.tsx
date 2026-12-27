"use client";

import { motion } from "framer-motion";

export type Mode = "defi" | "cefi";
const MODES: { id: Mode; label: string; sub: string }[] = [
  { id: "defi", label: "DeFi", sub: "wallets" },
  { id: "cefi", label: "CeFi", sub: "exchange files" },
];

/** DeFi (public wallets) or CeFi (uploaded exchange files): the two tabs on top of the form. */
export function ModeSwitch({ mode, onMode }: { mode: Mode; onMode: (m: Mode) => void }) {
  return (
    <div role="tablist" aria-label="Where your trades are" className="flex gap-1 pl-3">
      {MODES.map((o) => (
        <button
          key={o.id}
          id={`tab-${o.id}`}
          role="tab"
          type="button"
          aria-selected={mode === o.id}
          aria-controls="trade-source"
          tabIndex={mode === o.id ? 0 : -1}
          onClick={() => onMode(o.id)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            const next = MODES[(MODES.indexOf(o) + 1) % MODES.length].id;
            onMode(next);
            document.getElementById(`tab-${next}`)?.focus();
          }}
          className={`relative h-12 rounded-t-[14px] px-5 text-[15px] transition-colors ${mode === o.id ? "text-[#0a1148]" : "text-white hover:bg-white/10"}`}
        >
          {mode === o.id && <motion.span layoutId="mode-tab" transition={{ type: "spring", stiffness: 420, damping: 36 }} className="absolute inset-0 rounded-t-[14px] bg-white" />}
          <span className="relative">
            <span className="font-bold">{o.label}</span> {o.sub}
          </span>
        </button>
      ))}
    </div>
  );
}
