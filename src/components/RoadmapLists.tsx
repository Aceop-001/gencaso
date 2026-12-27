import roadmap from "@/lib/roadmap.json";

/** Number of planned (not yet live) entries on the DefiLlama roadmap. */
export const roadmapPlannedCount = roadmap.categories.reduce((n, c) => n + c.items.filter((x) => !x.live).length, 0);

const tvl = (m: number) => (m >= 1000 ? `$${(m / 1000).toFixed(1)}B` : `$${m}M`);

/** DefiLlama's top N per category, ranked by TVL. Live = supported and verified in Gencaso today. */
export function RoadmapLists() {
  return (
    <div className="!mt-6 border-b border-line">
      {roadmap.categories.map((c) => {
        const live = c.items.filter((x) => x.live).length;
        return (
          <details key={c.id} className="group border-t border-line">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 text-ink">
              <span className="text-[17px] font-semibold">Top {c.items.length} {c.label}</span>
              <span className="flex items-center gap-4 text-[14px]">
                {live > 0 && <span className="font-semibold text-good">{live} live</span>}
                <span className="text-ink-3">{c.items.length - live} planned</span>
                <span className="text-ink-3 transition group-open:rotate-180" aria-hidden>⌄</span>
              </span>
            </summary>
            <ol className="grid gap-x-4 gap-y-1 pb-6 text-[14px] sm:grid-cols-2 lg:grid-cols-3">
              {c.items.map((x) => (
                <li key={x.rank} className="flex min-w-0 items-baseline gap-2">
                  <span className="num w-6 shrink-0 text-right text-ink-3">{x.rank}</span>
                  <span className="truncate text-ink-2" title={`${x.name}, ${x.chains.join(", ")}, TVL ${tvl(x.tvlUsdM)}`}>
                    {x.name}
                  </span>
                  {x.live ? <span className="shrink-0 font-semibold text-good">live</span> : <span className="num shrink-0 text-ink-3">{tvl(x.tvlUsdM)}</span>}
                </li>
              ))}
            </ol>
          </details>
        );
      })}
    </div>
  );
}

export const roadmapMeta = { source: roadmap.source, fetchedOn: roadmap.fetchedOn, perCategory: roadmap.perCategory };
