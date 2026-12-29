/**
 * story-pages.ts — pure selection helpers for static story pages.
 * Build-time only; keeps newest-first ordering testable.
 */

/**
 * Upper bound for pre-rendered story pages. This is intentionally far above
 * the snapshot size: every story in the current snapshot gets a page.
 */
export const STORY_PAGE_LIMIT = 100_000

/** Home page keeps the newest 20 story links; the full list is at /all-stories. */
export const HOME_LATEST_STORY_LINKS = 20

export interface StoryPageIndexItem {
  id: string
  title?: string
  latestSeen?: number | null
}

function storyTimestamp(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : -Infinity
}

/**
 * Dedupe valid story ids, sort newest first by latestSeen (latest_seen_utc),
 * tie-break by id for a stable build, then keep the first `limit`.
 */
export function selectNewestStoryPages<T extends StoryPageIndexItem>(
  stories: readonly T[] | null | undefined,
  limit = STORY_PAGE_LIMIT,
): T[] {
  const max = Math.max(0, Math.floor(limit))
  if (!Array.isArray(stories) || max === 0) return []
  const seen = new Set<string>()
  const valid: T[] = []
  for (const story of stories) {
    if (!story || typeof story.id !== 'string') continue
    const id = story.id.trim()
    if (!id || !/^[A-Za-z0-9_-]+$/.test(id) || seen.has(id)) continue
    seen.add(id)
    valid.push({ ...story, id })
  }
  valid.sort((a, b) => {
    const at = storyTimestamp(a.latestSeen)
    const bt = storyTimestamp(b.latestSeen)
    if (at !== bt) return bt - at
    return a.id.localeCompare(b.id)
  })
  return valid.slice(0, max)
}
