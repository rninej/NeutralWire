import { readStoryIndex } from '@/lib/static-data'
import { HOME_LATEST_STORY_LINKS, selectNewestStoryPages } from '@/lib/story-pages'

/**
 * Server-rendered internal links to the newest built story pages.
 * Plain anchors only; all links are in the static HTML so crawlers can reach
 * every built story page without running the client feed.
 */
export function LatestStoryLinks() {
  const stories = selectNewestStoryPages(readStoryIndex(), HOME_LATEST_STORY_LINKS)
  if (stories.length === 0) return null
  const visible = stories.slice(0, 12)
  const rest = stories.slice(12)
  const linkClass = 'hover:underline'

  return (
    <section
      aria-labelledby="latest-stories-heading"
      className="mx-auto max-w-[1440px] px-4 pb-8 lg:px-6"
    >
      <h2
        id="latest-stories-heading"
        className="mb-3 text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground"
      >
        Latest stories
      </h2>
      <ul className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((story) => (
          <li key={story.id} className="truncate">
            <a href={`/story/${encodeURIComponent(story.id)}`} className={linkClass}>
              {story.title}
            </a>
          </li>
        ))}
      </ul>
      {rest.length > 0 ? (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer text-muted-foreground hover:underline">
            More latest stories ({rest.length})
          </summary>
          <ul className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
            {rest.map((story) => (
              <li key={story.id} className="truncate">
                <a href={`/story/${encodeURIComponent(story.id)}`} className={linkClass}>
                  {story.title}
                </a>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  )
}
