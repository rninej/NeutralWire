export interface StoryCompareLinkItem {
  key: string
  a: { name: string }
  b: { name: string }
  sharedCount: number
}

/** Maximum number of outlet-pair links shown on a story page. */
export const STORY_COMPARE_PAIR_LIMIT = 3

/**
 * Small block on story pages that links to the outlet comparison pages for
 * pairs present in the story group. Renders nothing when no pair exists.
 */
export function StoryCompareLinks({ pairs }: { pairs: readonly StoryCompareLinkItem[] }) {
  const links = pairs.slice(0, STORY_COMPARE_PAIR_LIMIT)
  if (links.length === 0) return null

  return (
    <section
      data-story-compares
      aria-labelledby="story-compares-heading"
      className="mt-10 rounded-2xl border border-border bg-muted/20 p-4"
    >
      <h2
        id="story-compares-heading"
        className="mb-2 text-lg font-extrabold tracking-tight"
      >
        How other outlets covered this
      </h2>
      <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
        Open the full comparison for two of the outlets in this story group.
      </p>
      <ul className="divide-y divide-border rounded-xl border border-border bg-background/60">
        {links.map((pair) => (
          <li key={pair.key} data-story-compare={pair.key} className="px-4 py-2.5">
            <a
              href={`/compare/${pair.key}`}
              className="text-sm font-semibold hover:underline"
            >
              {pair.a.name} vs {pair.b.name} coverage
            </a>
            <span className="mt-1 block text-xs text-muted-foreground">
              {pair.sharedCount} shared {pair.sharedCount === 1 ? 'story' : 'stories'}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
