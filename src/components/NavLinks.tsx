import Link from "next/link";

export const SITE_LINKS = [
  { href: "/ask", label: "Ask" },
  { href: "/check", label: "Check a return" },
  { href: "/stats", label: "Who pays" },
  { href: "/news", label: "Tax news" },
  { href: "/docs", label: "Docs" },
];

/** Header links. On a phone they live in the ⋯ menu. */
export function NavLinks({ current }: { current?: string }) {
  return (
    <nav aria-label="Main" className="hidden text-[15px] font-medium md:flex">
      {SITE_LINKS.map((l) => (
        <Link key={l.href} href={l.href} aria-current={current === l.href ? "page" : undefined} className="grid h-11 place-items-center rounded-full px-3 lg:px-4 text-white transition-colors hover:bg-white/15 aria-[current=page]:underline aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-8">{l.label}</Link>
      ))}
    </nav>
  );
}
