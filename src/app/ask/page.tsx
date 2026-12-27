import type { Metadata } from "next";
import { Ask } from "@/components/Ask";
import { SiteFooter } from "@/components/Socials";
import { SubHeader } from "@/components/SubHeader";

export const metadata: Metadata = {
  title: "Ask Gencaso",
  description: "Chat about crypto tax: staking, airdrops, NFTs, losses, filing dates. Paste a public wallet to find any trade and see the tax.",
};

export default function AskPage() {
  return (
    <main className="relative min-h-dvh overflow-x-clip">
      <SubHeader current="/ask" />
      <Ask />
      <div className="h-16" />
      <SiteFooter />
    </main>
  );
}
