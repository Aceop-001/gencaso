"use client";

import { useState } from "react";
import type { CountryCode } from "@/lib/tax";
import { MAX_WALLETS, splitWallets } from "@/lib/engine/combine";
import { validateAddress } from "@/lib/validation";
import { CountrySelect } from "./CountrySelect";

/**
 * The primary interaction: wallet(s), country, go. Several wallets (EVM, Solana and dYdX, separated by
 * commas, spaces or new lines) are analysed together into one combined report.
 */
export function WalletBar({
  country,
  onCountry,
  onSubmit,
  busy,
}: {
  country: CountryCode;
  onCountry: (c: CountryCode) => void;
  onSubmit: (addresses: string[]) => void;
  busy: boolean;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const parts = splitWallets(value);
  const checks = parts.map((p) => validateAddress(p));
  const allOk = checks.length > 0 && checks.every((c) => c.ok);
  const badge = !allOk ? null : checks.length > 1 ? `${checks.length} wallets` : checks[0].kind === "demo" ? null : checks[0].kind === "evm" ? "EVM" : checks[0].kind === "dydx" ? "dYdX" : "Solana";

  const submit = (raw = value) => {
    const list = splitWallets(raw);
    if (!list.length) return setError("Enter a public wallet address.");
    if (list.length > MAX_WALLETS) return setError(`Up to ${MAX_WALLETS} wallets per report.`);
    const results = list.map((p) => validateAddress(p));
    const bad = results.findIndex((r) => !r.ok);
    if (bad >= 0) return setError(list.length > 1 ? `Wallet ${bad + 1}: ${results[bad].error ?? "invalid address"}` : results[bad].error ?? "Invalid address");
    if (list.length > 1 && results.some((r) => r.kind === "demo")) return setError("The demo wallet can't be combined with real wallets.");
    setError(null);
    onSubmit(results.map((r) => r.normalized!));
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      noValidate
    >
      <label className="block px-4 pt-4 sm:px-6 sm:pt-5">
        <span className="text-[14px] font-semibold text-ink-2">Public wallet address</span>
        <span className="flex items-center gap-3">
          <input
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError(null);
            }}
            placeholder="0x, Solana or dydx1 address, or several"
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="off"
            aria-invalid={!!error}
            aria-describedby="wallet-help"
            className="h-14 w-full min-w-0 bg-transparent text-[17px] text-ink placeholder:text-ink-3 focus:outline-none sm:text-[19px]"
          />
          {badge && <span className="shrink-0 rounded-md bg-surface-2 px-2 py-1 text-[13px] font-semibold text-good">{badge}</span>}
        </span>
      </label>
      <div className="grid gap-2 border-t border-line p-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <CountrySelect value={country} onChange={onCountry} />
        <button type="submit" disabled={busy} className="btn btn-main h-16 px-8 text-[17px] sm:w-[190px]">
          {busy ? "Reading…" : "See the tax"}
        </button>
      </div>
      <div id="wallet-help" className="flex min-h-[52px] flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line px-4 py-3 text-[14px] text-ink-2 sm:px-6" aria-live="polite">
        {error ? <span role="alert" className="font-medium text-bad">{error}</span> : <span>Never your keys or seed phrase.</span>}
        <button
          type="button"
          onClick={() => {
            setValue("demo");
            submit("demo");
          }}
          className="link py-1 font-medium"
        >
          Try a demo wallet
        </button>
      </div>
    </form>
  );
}
