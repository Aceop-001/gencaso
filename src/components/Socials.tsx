import Link from "next/link";
import { SOCIAL } from "@/lib/social";

export function XIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

export function GitHubIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden fill="currentColor">
      <path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.7 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z" />
    </svg>
  );
}

const LEGAL_LINKS = [
  { href: "/ask", label: "Ask" },
  { href: "/check", label: "Check a return" },
  { href: "/stats", label: "Who pays" },
  { href: "/news", label: "Tax news" },
  { href: "/docs", label: "Docs" },
  { href: "/legal#disclaimer", label: "Disclaimer" },
  { href: "/legal#privacy", label: "Privacy" },
  { href: "/legal#terms", label: "Terms of use" },
];

/** Site footer: brand, legal links and the builder's profiles. */
export function SiteFooter() {
  const social = "grid h-12 w-12 place-items-center rounded-full bg-white text-[#0a1148] transition-colors hover:bg-[#ffa3d0]";
  return (
    <footer className="relative z-10 mx-auto max-w-[1320px] px-4 pb-8 pt-20 sm:px-8 sm:pt-28">
      <Link href="/" className="wide block w-fit text-[clamp(56px,14.6vw,206px)] leading-[0.8] text-white">Gencaso</Link>
      <div className="mt-10 flex flex-col gap-8 sm:flex-row sm:items-end sm:justify-between">
        <p className="max-w-[46ch] text-[15px] leading-relaxed text-ink-2">
          Estimates only, not tax, legal or financial advice. Gencaso reads public data and never asks for your keys. © {new Date().getFullYear()} Gencaso
        </p>
        <nav aria-label="Pages">
          <ul className="flex flex-wrap gap-x-6 gap-y-1 text-[15px]">
            {LEGAL_LINKS.map((l) => (
              <li key={l.href}><Link href={l.href} className="inline-block py-2 text-white underline-offset-4 hover:underline">{l.label}</Link></li>
            ))}
          </ul>
        </nav>
        <div className="flex gap-2">
          <a href={SOCIAL.x.url} target="_blank" rel="noopener noreferrer" aria-label={`X: ${SOCIAL.x.handle}`} title={SOCIAL.x.handle} className={social}><XIcon size={17} /></a>
          <a href={SOCIAL.github.url} target="_blank" rel="noopener noreferrer" aria-label={`GitHub: ${SOCIAL.github.handle}`} title={SOCIAL.github.handle} className={social}><GitHubIcon size={20} /></a>
        </div>
      </div>
    </footer>
  );
}
