"use client";

import { MotionConfig } from "framer-motion";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Atlas } from "@/components/Atlas";
import { CefiPanel } from "@/components/CefiPanel";
import { LivingLogo } from "@/components/LivingLogo";
import { ModeSwitch, type Mode } from "@/components/ModeSwitch";
import { MoreMenu } from "@/components/MoreMenu";
import { setOcean } from "@/components/ocean/state";
import { NavLinks } from "@/components/NavLinks";
import { NewsTeaser } from "@/components/NewsFeed";
import { ProtocolLogo } from "@/components/ProtocolLogo";
import { ScanSequence } from "@/components/ScanSequence";
import { SiteFooter } from "@/components/Socials";
import { TaxBloom } from "@/components/TaxBloom";
import { WalletBar } from "@/components/WalletBar";
import { buildCefiDataset, type CefiUpload } from "@/lib/cefi/dataset";
import { fetchRates } from "@/lib/client/direct";
import { readWalletSet } from "@/lib/client/read";
import { walletsOf } from "@/lib/engine/combine";
import type { WalletDataset } from "@/lib/engine/schema";
import { shortAddr } from "@/lib/format";
import { PROTOCOLS } from "@/lib/registry";
import { JURISDICTIONS, type CountryCode } from "@/lib/tax";

// The results screen brings the chart library with it: fetched when a scan starts, not on first visit
const loadResults = () => import("@/components/Results").then((m) => m.Results);
const Results = dynamic(loadResults);

type Phase = "idle" | "scanning" | "results";

const CATEGORY = { perp: "Perp DEX", prediction: "Prediction market", nft: "NFTs" } as const;

export default function Home() {
  const [phase, setPhase] = useState<Phase>("idle");
  // On the results dashboard the fish stays in front instead of diving behind the panels
  useEffect(() => {
    const root = document.documentElement;
    if (phase === "results") root.dataset.fishDepth = "front";
    else delete root.dataset.fishDepth;
    return () => {
      delete root.dataset.fishDepth;
    };
  }, [phase]);
  const [country, setCountry] = useState<CountryCode>("JP");
  const [address, setAddress] = useState("");
  const [dataset, setDataset] = useState<WalletDataset | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("defi");

  useEffect(() => setOcean({ country }), [country, phase]);

  const begin = (label: string) => {
    void loadResults();
    setAddress(label);
    setError(null);
    setPhase("scanning");
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const show = (ds: WalletDataset) => {
    setDataset(ds);
    setPhase("results");
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  const analyse = useCallback(async (addrs: string[], refresh = false) => {
    begin(addrs.length > 1 ? `${addrs.length} wallets: ${addrs.map(shortAddr).join(", ")}` : addrs[0]);
    try {
      // Each wallet is analysed (and cached) on its own, then combined into one report
      show((await readWalletSet(addrs, refresh)).dataset);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  // CeFi mode: files were read in the browser; only their dates go to the server, for exchange rates
  const analyseCefi = useCallback(async (uploads: CefiUpload[]) => {
    begin(uploads.map((u) => u.fileName).join(", "));
    try {
      show(buildCefiDataset(uploads, await fetchRates(uploads.flatMap((u) => u.events.map((e) => e.timestamp)))));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const reset = () => {
    setPhase("idle");
    setDataset(null);
    setError(null);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  const pickFromAtlas = (c: CountryCode) => {
    setCountry(c);
    window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  };

  return (
    <MotionConfig reducedMotion="user">
      <main id="main" className="relative min-h-dvh overflow-x-clip">
        <header className="relative z-40 mx-auto flex max-w-[1320px] items-center justify-between px-4 py-4 sm:px-8">
          <div className="flex items-center gap-2.5">
            {/* Touch the jellyfish and it dodges, then comes back; it never navigates */}
            <LivingLogo />
            <button onClick={reset} className="wide rounded-lg py-2 text-[23px] leading-none text-white" aria-label="Gencaso home">Gencaso</button>
          </div>
          <div className="flex items-center gap-1 text-[15px] font-medium">
            <NavLinks />
            <MoreMenu />
          </div>
        </header>

        {phase === "results" && dataset ? (
          <Results dataset={dataset} country={country} onCountry={setCountry} onReset={reset} onRefresh={() => analyse(walletsOf(dataset), true)} />
        ) : (
          <section className="relative z-20 mx-auto grid max-w-[1320px] items-center px-4 pb-16 sm:px-8 lg:min-h-[calc(100dvh-76px)] lg:grid-cols-[minmax(0,1.12fr)_minmax(0,.88fr)] lg:gap-10">
            {/* Berth for the jellyfish: beside the form, or above it on a phone */}
            <div aria-hidden className="pointer-events-none flex justify-center pb-[54px] pt-4 lg:order-2 lg:pb-[22vh] lg:pt-0">
              <div data-medusa="pin" className="aspect-square w-[min(43vw,200px)] lg:w-[min(32vw,54vh)]" />
            </div>
            <div className="min-w-0 lg:order-1">
              {phase === "scanning" ? (
                <ScanSequence address={address} error={error} onRetry={reset} />
              ) : (
                <>
                  <h1 key={mode} className="wide text-[clamp(35px,5.15vw,88px)] leading-[0.98] text-white">
                    <span className="unfurl block whitespace-nowrap">{mode === "defi" ? "Paste a wallet." : "Drop in a file."}</span>
                    <span className="unfurl unfurl-2 block whitespace-nowrap">See the tax.</span>
                  </h1>
                  <p className="mt-5 max-w-[52ch] text-[17px] leading-relaxed text-ink-2 sm:text-[18px]">
                    {mode === "defi"
                      ? `Gencaso reads your perp, prediction market and NFT trades and estimates the tax under the rules of ${JURISDICTIONS.length} countries. Then it shows what moves that tax and when to file.`
                      : `Gencaso reads your exchange export on your own device and estimates the tax under the rules of ${JURISDICTIONS.length} countries.`}
                  </p>
                  <div className="mt-8 max-w-[660px]">
                    <ModeSwitch mode={mode} onMode={setMode} />
                    <div id="trade-source" role="tabpanel" aria-labelledby={`tab-${mode}`} className="sheet relative z-20 rounded-[20px] !bg-white shadow-[0_50px_90px_-40px_rgba(4,8,60,.75)]">
                      {mode === "defi" ? <WalletBar country={country} onCountry={setCountry} onSubmit={analyse} busy={false} /> : <CefiPanel country={country} onCountry={setCountry} onSubmit={analyseCefi} />}
                    </div>
                  </div>
                </>
              )}
            </div>
          </section>
        )}

        {phase === "idle" && (
          <>
            <Atlas country={country} onPick={pickFromAtlas} />
            <BothSides />
            <WhoPays />
            <NewsTeaser />
            <Reads />
          </>
        )}
        {phase !== "scanning" && <SiteFooter />}
      </main>
    </MotionConfig>
  );
}

/** The two uses: a trader working out their tax, and a tax office checking a return. */
function BothSides() {
  const side = "wide text-[clamp(26px,3vw,44px)] leading-[1.02] text-white";
  return (
    <section aria-labelledby="sides-title" className="relative z-10 mx-auto max-w-[1320px] px-4 pt-28 sm:px-8 sm:pt-44">
      <h2 id="sides-title" className="wide max-w-[17ch] text-[clamp(34px,5vw,76px)] leading-[0.98] text-white">The same numbers for both sides</h2>
      <div className="mt-12 grid gap-14 md:grid-cols-2 md:gap-16">
        <div>
          <h3 className={side}>If you owe the tax</h3>
          <p className="mt-4 max-w-[46ch] text-[17px] leading-relaxed text-ink-2">See whether your losses and fees count, what one more trade would cost you, and every year side by side. Then put the filing date in your calendar.</p>
          <a href="#main" className="btn btn-main mt-7">Work out my tax</a>
        </div>
        <div>
          <h3 className={side}>If you check returns</h3>
          <p className="mt-4 max-w-[46ch] text-[17px] leading-relaxed text-ink-2">Compare up to 20 declared amounts with what each wallet&apos;s public trades show. Every result comes with its transactions, so anyone can repeat it.</p>
          <Link href="/check" className="btn btn-line mt-7">Check a return</Link>
        </div>
      </div>
    </section>
  );
}

/** What governments really collect, with a way into the full report. */
function WhoPays() {
  return (
    <section aria-labelledby="pays-title" className="relative z-10 mx-auto max-w-[1320px] px-4 pt-28 sm:px-8 sm:pt-44">
      <h2 id="pays-title" className="wide max-w-[17ch] text-[clamp(34px,5vw,76px)] leading-[0.98] text-white">What tax offices really bring in</h2>
      <p className="mb-12 mt-5 max-w-[56ch] text-[17px] leading-relaxed text-ink-2">Real figures governments have published. The bigger the bell, the more crypto tax. Pink was collected in the ordinary way, yellow was billed after audits.</p>
      <TaxBloom />
      <Link href="/stats" className="btn btn-line mt-10">See all {JURISDICTIONS.length} countries</Link>
    </section>
  );
}

/** What Gencaso can read today, and what it never asks for. */
function Reads() {
  const live = PROTOCOLS.filter((p) => p.status === "live");
  return (
    <section aria-labelledby="reads-title" className="relative z-10 mx-auto max-w-[1320px] px-4 pt-28 sm:px-8 sm:pt-44">
      <h2 id="reads-title" className="wide max-w-[20ch] text-balance text-[clamp(34px,5vw,76px)] leading-[0.98] text-white">{live.length} places it reads today</h2>
      <ul className="mt-10 grid grid-cols-2 gap-x-6 gap-y-8 sm:mt-14 lg:grid-cols-4">
        {live.map((p) => (
          <li key={p.id} className="flex items-center gap-3 sm:gap-4">
            <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-[16px] bg-white sm:h-16 sm:w-16"><ProtocolLogo protocol={p.id} size={40} /></span>
            <span className="min-w-0">
              <span className="block truncate text-[17px] font-semibold text-white sm:text-[20px]">{p.name}</span>
              <span className="block text-[14px] text-ink-2">{CATEGORY[p.category]}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-14 grid gap-8 text-[17px] leading-relaxed text-ink-2 sm:mt-20 md:grid-cols-2 md:gap-16">
        <p className="max-w-[52ch]">
          Each one was checked against real wallets before we called it live. <Link href="/docs#protocols" className="link">See what each one covers</Link>.
        </p>
        <p className="max-w-[52ch]">A public address is all it takes. Gencaso never asks for a private key, seed phrase or signature, and refuses one if you paste it by mistake.</p>
      </div>
    </section>
  );
}
