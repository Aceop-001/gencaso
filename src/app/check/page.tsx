import type { Metadata } from "next";
import { CheckReturns } from "@/components/CheckReturns";
import { SiteFooter } from "@/components/Socials";
import { SubHeader } from "@/components/SubHeader";

export const metadata: Metadata = {
  title: "Check a crypto tax return, Gencaso",
  description: "For tax offices, accountants and traders: compare a declared crypto amount with what the wallet's public trades show.",
};

export default function CheckPage() {
  return (
    <main className="relative min-h-dvh overflow-x-clip">
      <SubHeader current="/check" />
      <div className="relative z-10 mx-auto flex max-w-[1320px] items-center justify-between gap-6 px-4 pb-14 pt-6 sm:px-8 sm:pb-20 sm:pt-12">
        <div className="min-w-0">
          <h1 className="wide text-[clamp(38px,6.4vw,100px)] leading-[0.95] text-white">Check a return</h1>
          <p className="mt-5 max-w-[58ch] text-[17px] leading-relaxed text-ink-2">For tax offices, accountants and anyone about to file. Enter a public wallet and the amount declared, and compare it with what its trades show under that country&apos;s rules.</p>
        </div>
        <div aria-hidden data-medusa="" className="pointer-events-none hidden aspect-square w-[min(20vw,250px)] shrink-0 md:block" />
      </div>
      <div data-covers-water className="sheet relative z-10 rounded-t-[28px] sm:rounded-t-[44px]">
        <div className="mx-auto max-w-[1320px] px-4 py-10 sm:px-8 sm:py-16">
          <CheckReturns />
          <section aria-labelledby="fair-title" className="mt-20 border-t border-line pt-10">
            <h2 id="fair-title" className="semi text-[26px] text-ink">Use it fairly</h2>
            <div className="mt-4 grid gap-x-16 gap-y-4 text-[16px] leading-relaxed text-ink-2 md:grid-cols-2">
              <p>A difference is a reason to ask, not proof of anything. Trades elsewhere, unknown purchase costs and unsettled law all cause honest gaps, and results are estimates.</p>
              <p>A public address doesn&apos;t show who owns it. Only check wallets that belong to the person, or that you&apos;re allowed to look into.</p>
              <p>Declared amounts never leave this page. Only wallet addresses and trade dates are sent, to read the trades and exchange rates.</p>
              <p>Every result has a spreadsheet with each transaction and its link, the rules version used and a fingerprint of the data, so someone else can repeat the check.</p>
            </div>
          </section>
        </div>
      </div>
      <SiteFooter />
    </main>
  );
}
