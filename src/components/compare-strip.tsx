import type { ComparePair } from '@/lib/compare-pages'

/** Number of top outlet pairs shown on the home page. */
export const HOME_COMPARE_PAIR_COUNT = 6

/**
 * Light, server-rendered strip of the outlet pairs with the most shared
 * stories. Plain links only: no client component, no request-time work.
 */
export function CompareStrip({ pairs }: { pairs: readonly ComparePair[] }) {
  const top = pairs.slice(0, HOME_COMPARE_PAIR_COUNT)
  if (top.length === 0) return null

  return (
    <section
      data-home-compare-strip
      aria-labelledby="home-compare-heading"
      className="mx-auto max-w-[1440px] px-4 pb-8 lg:px-6"
    >
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <h2
          id="home-compare-heading"
          className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground"
        >
          Compare two outlets
        </h2>
        <a
          href="/compare"
          data-home-compare-all
          className="text-xs font-semibold underline"
        >
          All comparisons
        </a>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {top.map((pair) => (
          <li
            key={pair.key}
            data-home-compare-pair={pair.key}
            className="rounded-xl border border-border bg-card/40 px-4 py-3"
          >
            <a
              href={`/compare/${pair.key}`}
              className="text-sm font-semibold hover:underline"
            >
              {pair.a.name} vs {pair.b.name}
            </a>
            <div className="mt-1 text-xs text-muted-foreground">
              {pair.sharedCount} shared {pair.sharedCount === 1 ? 'story' : 'stories'}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
