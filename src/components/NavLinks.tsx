import Link from "next/link";

export const SITE_LINKS = [
  { href: "/stats", label: "Who pays" },
  { href: "/news", label: "Tax news" },
  { href: "/docs", label: "Docs" },
];

/** Header links. On a phone they live in the ⋯ menu, except Docs. */
export function NavLinks({ current }: { current?: string }) {
  return (
    <nav aria-label="Main" className="flex text-[15px] font-medium">
      {SITE_LINKS.map((l) => (
        <Link key={l.href} href={l.href} aria-current={current === l.href ? "page" : undefined} className={`h-11 place-items-center rounded-full px-4 text-white transition-colors hover:bg-white/15 aria-[current=page]:underline aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-8 ${l.href === "/docs" ? "grid" : "hidden sm:grid"}`}>{l.label}</Link>
      ))}
    </nav>
  );
}
