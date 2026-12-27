"use client";

import { useEffect, useState } from "react";
import { setOcean } from "./ocean/state";

const STAGES = ["Checking the address", "Asking each protocol", "Reading the trades"];
const SLOW_AFTER_MS = 20_000;

/**
 * Shown while a wallet is read. The first two steps pass quickly; the last one stays until the real
 * response arrives, so the screen never claims to be further along than it is.
 */
export function ScanSequence({ address, error, onRetry }: { address: string; error: string | null; onRetry: () => void }) {
  const [stage, setStage] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setStage((s) => Math.min(s + 1, STAGES.length - 1)), 650);
    return () => clearInterval(t);
  }, []);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(t);
  }, []);
  // Trades rush up the jellyfish's tentacles while the real ones are being read
  useEffect(() => {
    setOcean({ rush: error ? 0 : 1 });
    return () => setOcean({ rush: 0 });
  }, [error]);

  if (error)
    return (
      <div className="sheet w-full max-w-xl rounded-[20px] p-6 sm:p-8" role="alert">
        <h1 className="semi text-2xl text-ink">This wallet couldn&apos;t be read</h1>
        <p className="mt-3 break-words text-[15px] leading-relaxed text-ink-2">{error}</p>
        <button onClick={onRetry} className="btn btn-main mt-6">Back to the form</button>
      </div>
    );

  return (
    <div role="status" aria-live="polite" className="w-full max-w-xl">
      <p className="break-all text-[15px] text-ink-2">{address === "demo" ? "Demo wallet with made-up trades" : address}</p>
      <ol className="mt-6 space-y-3">
        {STAGES.map((s, i) => (
          <li
            key={s}
            aria-current={i === stage ? "step" : undefined}
            className="origin-left text-[clamp(26px,3.6vw,52px)] leading-[1.1] transition-all duration-500"
            style={{ fontStretch: i === stage ? "122%" : "88%", fontWeight: i === stage ? 750 : 450, opacity: i === stage ? 1 : i < stage ? 0.72 : 0.42 }}
          >
            {s}
          </li>
        ))}
      </ol>
      <p className="mt-8 text-[15px] text-ink-2">{slow ? "Still reading. Wallets with thousands of trades can take a few minutes." : "Most wallets take a few seconds."}</p>
    </div>
  );
}
