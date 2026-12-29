/**
 * outlet-stories-data.ts — tiny build-time reader for public/data/outlet-stories.json.
 * Shared by the "More from <outlet>" block on story pages and the grouped
 * outlet story list on outlet pages.
 */
import fs from 'node:fs'
import path from 'node:path'

const DATA_DIR = path.join(process.cwd(), 'public', 'data')

function readOutletStoriesJson(): OutletStoriesFile | null {
  try {
    const file = path.join(DATA_DIR, 'outlet-stories.json')
    if (!fs.existsSync(file)) return null
    return JSON.parse(fs.readFileSync(file, 'utf8')) as OutletStoriesFile
  } catch {
    return null
  }
}

export interface OutletStoryEntry {
  id: string
  title: string
  latestSeen: number | null
}

export interface OutletStoryBucket {
  id: string
  name: string
  stories: OutletStoryEntry[]
}

interface OutletStoriesFile {
  outlets?: Record<string, unknown>
  byName?: Record<string, unknown>
}

interface OutletStoriesIndex {
  outlets: Record<string, OutletStoryBucket>
  byName: Record<string, string>
}

const STORY_ID_RE = /^[A-Za-z0-9_-]+$/

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/\s+/g, ' ').trim()
}

let memo: OutletStoriesIndex | undefined

function readIndex(): OutletStoriesIndex {
  if (memo) return memo
  const raw = readOutletStoriesJson() || {}
  const outlets: Record<string, OutletStoryBucket> = {}
  const byName: Record<string, string> = {}

  if (raw.outlets && typeof raw.outlets === 'object') {
    for (const [key, value] of Object.entries(raw.outlets)) {
      if (!value || typeof value !== 'object') continue
      const item = value as Record<string, unknown>
      const id = str(item.id) || key
      const name = str(item.name) || id
      const stories: OutletStoryEntry[] = []
      const seen = new Set<string>()
      for (const row of Array.isArray(item.stories) ? item.stories : []) {
        if (!row || typeof row !== 'object') continue
        const story = row as Record<string, unknown>
        const storyId = str(story.id)
        const title = str(story.title)
        if (!STORY_ID_RE.test(storyId) || !title || seen.has(storyId)) continue
        seen.add(storyId)
        const seenAt = Number(story.latestSeen)
        stories.push({
          id: storyId,
          title,
          latestSeen: Number.isFinite(seenAt) && seenAt > 0 ? seenAt : null,
        })
      }
      stories.sort((a, b) => {
        const at = a.latestSeen ?? -Infinity
        const bt = b.latestSeen ?? -Infinity
        if (at !== bt) return bt - at
        return a.id.localeCompare(b.id)
      })
      outlets[key.toLowerCase()] = { id, name, stories }
    }
  }

  if (raw.byName && typeof raw.byName === 'object') {
    for (const [name, value] of Object.entries(raw.byName)) {
      const key = str(value).toLowerCase()
      if (key) byName[normalizeName(name)] = key
    }
  }
  memo = { outlets, byName }
  return memo
}

export function readOutletStoriesForOutletId(id: string): OutletStoryBucket | null {
  const key = str(id).toLowerCase()
  if (!key) return null
  return readIndex().outlets[key] || null
}

/**
 * Newest 3 other stories from the same outlet as the story's first listed
 * outlet article. Returns null when there is no outlet or no other story.
 */
export function readMoreFromOutlet(
  storyId: string,
  sourceId?: string | null,
  sourceName?: string | null,
): { outletId: string; outletName: string; stories: OutletStoryEntry[] } | null {
  const index = readIndex()
  let bucket: OutletStoryBucket | null = null
  const idKey = str(sourceId).toLowerCase()
  if (idKey && index.outlets[idKey]) bucket = index.outlets[idKey]
  if (!bucket) {
    const nameKey = normalizeName(str(sourceName))
    const mapped = nameKey ? index.byName[nameKey] : ''
    if (mapped && index.outlets[mapped]) bucket = index.outlets[mapped]
  }
  if (!bucket) {
    const nameKey = normalizeName(str(sourceName))
    if (nameKey) {
      bucket =
        Object.values(index.outlets).find(
          (item) => normalizeName(item.name) === nameKey,
        ) || null
    }
  }
  if (!bucket) return null
  const stories = bucket.stories
    .filter((story) => story.id !== storyId)
    .slice(0, 3)
  if (stories.length === 0) return null
  return { outletId: bucket.id, outletName: bucket.name, stories }
}
