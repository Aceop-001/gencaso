import Link from "next/link";
import { LivingLogo } from "./LivingLogo";
import { MoreMenu } from "./MoreMenu";
import { NavLinks } from "./NavLinks";

/** Header for every page but the calculator. */
export function SubHeader({ current }: { current?: string }) {
  return (
    <header className="relative z-40 mx-auto flex max-w-[1320px] items-center justify-between px-4 py-4 sm:px-8">
      <div className="flex items-center gap-2.5">
        {/* Same living jellyfish as the homepage: touch it and it dodges, then comes back */}
        <LivingLogo />
        <Link href="/" className="wide rounded-lg py-2 text-[23px] leading-none text-white" aria-label="Gencaso calculator">Gencaso</Link>
      </div>
      <div className="flex items-center gap-1">
        <NavLinks current={current} />
        <MoreMenu />
      </div>
    </header>
  );
}
