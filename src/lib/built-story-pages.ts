import { readStaticStory, readStoryIndex } from './static-data'
import { readStoryPageIds } from './story-page-data'
import { STORY_PAGE_LIMIT } from './story-pages'

export interface BuiltStoryPage {
  id: string
  title: string
  latestSeen: number | null
  outlets?: string[]
}

/**
 * The exact story pages the static build renders, in build order.
 * This is the single source for story links on /all-stories, the sitemap
 * and the home top-stories list, so no link can point to a missing page.
 */
export function readBuiltStoryPages(): BuiltStoryPage[] {
  const index = new Map(readStoryIndex().map((story) => [story.id, story]))
  const out: BuiltStoryPage[] = []
  const seen = new Set<string>()
  for (const id of readStoryPageIds().slice(0, STORY_PAGE_LIMIT)) {
    if (seen.has(id)) continue
    seen.add(id)
    const entry = index.get(id)
    const record = entry?.title ? null : readStaticStory(id)
    const title = entry?.title || record?.topic?.title?.trim() || ''
    if (!title) continue
    const latestSeen =
      entry?.latestSeen ?? (record?.topic?.latestSeen || null)
    out.push({
      id,
      title,
      latestSeen: latestSeen || null,
      outlets: entry?.outlets,
    })
  }
  return out
}
