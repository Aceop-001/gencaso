import { MAX_WALLETS, splitWallets } from "./engine/combine";
import type { Jurisdiction, TaxYear } from "./tax";
import { validateAddress } from "./validation";

/** Checking declared returns against on-chain activity. Declared amounts stay in the browser. */
export const MAX_RETURNS = 20;
/** Prices, exchange rates and rounding differ between tools, so small gaps mean nothing. */
export const TOLERANCE = 0.05;

export type Verdict = "match" | "chain-higher" | "declared-higher" | "incomplete";

export function verdict(declared: number, found: number, complete: boolean): Verdict {
  if (!complete) return "incomplete";
  if (Math.abs(found - declared) <= Math.max(1, Math.max(found, declared) * TOLERANCE)) return "match";
  return found > declared ? "chain-higher" : "declared-higher";
}

/** "1,250.50", "1 250,50" or "1250" as a number; null when it isn't an amount. */
export function parseAmount(raw: string): number | null {
  let s = raw.replace(/[\s'’]/g, "");
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const dot = s.lastIndexOf(".");
  const comma = s.lastIndexOf(",");
  if (dot >= 0 && comma >= 0) s = dot > comma ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(",", ".");
  else if (comma >= 0) s = /^\d{1,3}(,\d{2,3})*,\d{3}$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Two spreadsheet columns (wallets, amount) as rows. Several wallets for one person are separated by spaces. */
export function parseRows(text: string): { wallets: string; declared: string }[] {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).flatMap((l) => {
    const m = /^(.*?)\s*[\t;,]\s*([\d.,\s'’]+)$/.exec(l);
    const wallets = (m ? m[1] : l).trim();
    // A heading row has no address in it
    return splitWallets(wallets).some((w) => validateAddress(w).ok) ? [{ wallets, declared: m ? m[2].trim() : "" }] : [];
  });
}

export function readWallets(input: string): { wallets: string[] } | { error: string } {
  const parts = splitWallets(input);
  if (!parts.length) return { error: "Enter a public wallet address." };
  if (parts.length > MAX_WALLETS) return { error: `Up to ${MAX_WALLETS} wallets per return.` };
  const checks = parts.map((p) => validateAddress(p));
  const bad = checks.find((c) => !c.ok);
  if (bad) return { error: bad.error ?? "Invalid address" };
  if (checks.length > 1 && checks.some((c) => c.kind === "demo")) return { error: "The demo wallet can't be combined with real wallets." };
  return { wallets: checks.map((c) => c.normalized!) };
}

/** Tax years with verified rules that have already started, newest first. */
export function startedYears(j: Jurisdiction, now: number): TaxYear[] {
  const years = new Map<string, TaxYear>();
  for (let t = Date.UTC(2023, 0, 15); t <= now; t += 28 * 86_400_000) {
    const y = j.taxYearOf(t);
    if (j.supportedYears.includes(y.id)) years.set(y.id, y);
  }
  const cur = j.taxYearOf(now);
  if (j.supportedYears.includes(cur.id)) years.set(cur.id, cur);
  return [...years.values()].sort((a, b) => b.start - a.start);
}

const cell = (v: string | number) => {
  const s = String(v);
  // Text that a spreadsheet could run as a formula is made plain
  const safe = typeof v === "string" && /^[=+\-@\t]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export const toCsv = (rows: (string | number)[][]) => rows.map((r) => r.map(cell).join(",")).join("\r\n");
