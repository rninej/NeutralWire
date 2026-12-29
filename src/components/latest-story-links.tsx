import Link from '@/components/no-prefetch-link'
import { readTopStories } from '@/lib/top-stories-data'
import { readStoryPageCount } from '@/lib/all-stories-data'
import {
  allStoriesHref,
  allStoriesPageCount,
} from '@/lib/all-stories'
import { buildTopStoriesSearchScript } from '@/lib/top-stories'
import { splitPercentages } from '@/lib/lean-split.mjs'

/**
 * Server-rendered top 20 stories with their left/centre/right outlet split,
 * a plain client-side search box that loads top-stories.json only on typing,
 * and links to every paginated /all-stories page.
 *
 * The full story-page list moved to /all-stories to keep the home HTML light.
 */
export function LatestStoryLinks() {
  const stories = readTopStories()
  const totalStories = readStoryPageCount()
  const totalPages = allStoriesPageCount(totalStories)
  const pages = Array.from({ length: totalPages }, (_, index) => index + 1)

  return (
    <section
      data-home-top-stories
      aria-labelledby="latest-stories-heading"
      className="mx-auto max-w-[1440px] px-4 pb-8 lg:px-6"
    >
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <h2
          id="latest-stories-heading"
          className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground"
        >
          Top stories
        </h2>
        <Link
          href="/all-stories"
          data-all-stories-link
          className="text-xs font-semibold underline"
        >
          All stories
        </Link>
      </div>

      <label htmlFor="top-stories-search" className="sr-only">
        Search top stories
      </label>
      <input
        id="top-stories-search"
        data-top-stories-search
        type="search"
        placeholder="Search top stories by headline, outlet or lean"
        autoComplete="off"
        spellCheck={false}
        className="mb-2 w-full max-w-md rounded-md border border-border bg-background px-3 py-1.5 text-xs outline-none focus:ring-2 focus:ring-ring"
      />
      <p
        id="top-stories-search-status"
        data-top-stories-status
        aria-live="polite"
        className="mb-2 text-xs text-muted-foreground"
      >
        Showing the {stories.length} newest stories.
      </p>

      <ul
        id="top-stories-list"
        data-top-stories-list
        className="divide-y divide-border border-y border-border"
      >
        {stories.map((story) => {
          const percents = splitPercentages(story.counts)
          const total =
            story.counts.left + story.counts.center + story.counts.right
          const splitAttr = `${total},${percents.left},${percents.center},${percents.right}`
          return (
            <li
              key={story.id}
              data-top-story
              data-story-id={story.id}
              className="flex flex-col gap-0.5 py-1.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3"
            >
              <Link
                href={`/story/${encodeURIComponent(story.id)}`}
                className="text-xs font-medium hover:underline"
              >
                {story.title}
              </Link>
              <span
                data-story-split
                data-split={splitAttr}
                className="shrink-0 text-[11px] tabular-nums text-muted-foreground"
              >
                Left {story.counts.left} · Centre {story.counts.center} · Right{' '}
                {story.counts.right} ({percents.left}% · {percents.center}% ·{' '}
                {percents.right}%)
              </span>
            </li>
          )
        })}
      </ul>
      {stories.length === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">
          Story links are not in this snapshot.
        </p>
      ) : null}

      <nav
        aria-label="All stories pages"
        className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
      >
        <span>All {totalStories} story pages:</span>
        {pages.map((page) => (
          <Link
            key={page}
            href={allStoriesHref(page)}
            className="hover:underline"
          >
            {page}
          </Link>
        ))}
      </nav>

      <script
        data-top-stories-script
        dangerouslySetInnerHTML={{
          __html: buildTopStoriesSearchScript(),
        }}
      />
    </section>
  )
}
