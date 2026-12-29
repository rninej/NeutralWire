/**
 * story-page-data.ts — tiny build-time reader for /story/<id> pages.
 *
 * Reads only the one story snapshot the page renders, plus the small
 * newest-first list of built story ids. It never loads the full open-data
 * document or the full outlet registry.
 */
import fs from 'node:fs'
import path from 'node:path'
import type { TopicArticle } from '@/lib/news-aggregator'
import {
  readMoreFromOutlet,
  type OutletStoryEntry,
} from '@/lib/outlet-stories-data'

const DATA_DIR = path.join(process.cwd(), 'public', 'data')
const STORY_ID_RE = /^[A-Za-z0-9_-]+$/

export interface StoryPageRecord {
  topic: TopicArticle & { archivedAt?: number }
  storedSummary: string | null
}

export interface RelatedStoryLink {
  id: string
  title: string
  latestSeen?: number
}

export interface StoryCompareLink {
  key: string
  a: { name: string }
  b: { name: string }
  sharedCount: number
}

function readJson<T>(rel: string): T | null {
  try {
    const file = path.join(DATA_DIR, rel)
    if (!fs.existsSync(file)) return null
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T
  } catch {
    return null
  }
}

/** Read one story snapshot: public/data/stories/<id>.json. */
export function readStoryPage(id: string): StoryPageRecord | null {
  if (!STORY_ID_RE.test(id)) return null
  const raw = readJson<Partial<StoryPageRecord>>(`stories/${id}.json`)
  if (!raw || !raw.topic) return null
  return {
    topic: raw.topic,
    storedSummary: typeof raw.storedSummary === 'string' ? raw.storedSummary : null,
  }
}

/**
 * Newest-first story ids selected for static story pages: every story in the
 * snapshot, plus any older top stories linked from the last 30 daily reports.
 * Written at build time by scripts/build-open-data.mjs and the export script.
 */
export function readStoryPageIds(): string[] {
  const index = readJson<{ storyIds?: unknown; ids?: unknown }>('story-pages.json')
  const raw = Array.isArray(index?.storyIds)
    ? index!.storyIds
    : Array.isArray(index?.ids)
      ? index!.ids
      : []
  const seen = new Set<string>()
  const ids: string[] = []
  for (const value of raw) {
    if (typeof value !== 'string') continue
    const id = value.trim()
    if (!id || !STORY_ID_RE.test(id) || seen.has(id)) continue
    seen.add(id)
    ids.push(id)
  }
  return ids
}

let comparesMemo: Record<string, StoryCompareLink[]> | undefined

function readStoryComparesIndex(): Record<string, StoryCompareLink[]> {
  if (comparesMemo !== undefined) return comparesMemo
  const map: Record<string, StoryCompareLink[]> = {}
  const raw = readJson<{ stories?: unknown }>('story-compares.json')
  const stories = raw?.stories
  if (stories && typeof stories === 'object') {
    for (const [key, rows] of Object.entries(stories as Record<string, unknown>)) {
      if (!Array.isArray(rows)) continue
      const clean: StoryCompareLink[] = []
      for (const row of rows) {
        if (!row || typeof row !== 'object') continue
        const item = row as { key?: unknown; a?: { name?: unknown }; b?: { name?: unknown }; sharedCount?: unknown }
        if (typeof item.key !== 'string' || !item.key.trim()) continue
        const aName = typeof item.a?.name === 'string' ? item.a.name : ''
        const bName = typeof item.b?.name === 'string' ? item.b.name : ''
        const count = Number(item.sharedCount)
        if (!aName || !bName || !Number.isFinite(count) || count <= 0) continue
        clean.push({ key: item.key.trim(), a: { name: aName }, b: { name: bName }, sharedCount: count })
      }
      map[key] = clean
    }
  }
  comparesMemo = map
  return map
}

/** Up to 3 compare pages for pairs of outlets in one built story group. */
export function readStoryCompares(id: string): StoryCompareLink[] {
  if (!STORY_ID_RE.test(id)) return []
  return readStoryComparesIndex()[id] || []
}

let relatedMemo: Record<string, RelatedStoryLink[]> | undefined

function readRelatedIndex(): Record<string, RelatedStoryLink[]> {
  if (relatedMemo !== undefined) return relatedMemo
  const map: Record<string, RelatedStoryLink[]> = {}
  const raw = readJson<{ stories?: unknown }>('story-related.json')
  const stories = raw?.stories
  if (stories && typeof stories === 'object') {
    for (const [key, rows] of Object.entries(stories as Record<string, unknown>)) {
      if (!Array.isArray(rows)) continue
      const clean: RelatedStoryLink[] = []
      for (const row of rows) {
        if (!row || typeof row !== 'object') continue
        const item = row as Partial<RelatedStoryLink>
        if (typeof item.id !== 'string' || !STORY_ID_RE.test(item.id)) continue
        if (typeof item.title !== 'string' || !item.title.trim()) continue
        clean.push({
          id: item.id,
          title: item.title,
          latestSeen:
            typeof item.latestSeen === 'number' && Number.isFinite(item.latestSeen)
              ? item.latestSeen
              : undefined,
        })
      }
      map[key] = clean
    }
  }
  relatedMemo = map
  return map
}

/**
 * Up to 3 related stories for a static story page. Only ids in the exported
 * story-pages index are returned, so links can never point to a missing page.
 */
export function readStoryRelated(id: string): RelatedStoryLink[] {
  if (!STORY_ID_RE.test(id)) return []
  const pageIds = readStoryPageIds()
  const allowed = new Set(pageIds)
  const index = readRelatedIndex()
  const out: RelatedStoryLink[] = []
  const seen = new Set<string>([id])

  for (const row of index[id] || []) {
    if (out.length >= 3) break
    if (seen.has(row.id) || !allowed.has(row.id)) continue
    seen.add(row.id)
    out.push(row)
  }

  // Fallback for an older snapshot without story-related.json: use the newest
  // other exported story pages so every page still gets 3 valid links.
  if (out.length < 3) {
    for (const pageId of pageIds) {
      if (out.length >= 3) break
      if (seen.has(pageId) || !allowed.has(pageId)) continue
      const record = readStoryPage(pageId)
      const title = record?.topic.title
      if (!title) continue
      seen.add(pageId)
      out.push({
        id: pageId,
        title,
        latestSeen: record.topic.latestSeen,
      })
    }
  }
  return out
}

/**
 * Newest 3 other stories from the story's first listed outlet. Used by the
 * small "More from <outlet>" links block on every story page.
 */
export function readStoryMoreFromOutlet(
  id: string,
  articles: readonly { sourceId?: string | null; sourceName?: string | null }[],
): { outletName: string; stories: OutletStoryEntry[] } | null {
  if (!STORY_ID_RE.test(id) || !Array.isArray(articles)) return null
  for (const article of articles) {
    if (!article) continue
    const found = readMoreFromOutlet(id, article.sourceId, article.sourceName)
    if (found) return { outletName: found.outletName, stories: found.stories }
  }
  return null
}

interface BuiltOutletSlugIndex {
  byId?: Record<string, unknown>
  byName?: Record<string, unknown>
}

let outletSlugsMemo: { byId: Record<string, string>; byName: Record<string, string> } | undefined

/** Outlet slugs that have a generated /outlet/<slug> page. */
export function readBuiltOutletSlugs(): { byId: Record<string, string>; byName: Record<string, string> } {
  if (outletSlugsMemo) return outletSlugsMemo
  const raw = readJson<BuiltOutletSlugIndex>('outlet-slugs.json')
  const clean = (value: unknown): Record<string, string> => {
    const out: Record<string, string> = {}
    if (value && typeof value === 'object') {
      for (const [key, slug] of Object.entries(value as Record<string, unknown>)) {
        if (typeof slug === 'string' && slug.trim()) out[key] = slug.trim()
      }
    }
    return out
  }
  outletSlugsMemo = { byId: clean(raw?.byId), byName: clean(raw?.byName) }
  return outletSlugsMemo
}

/** Built outlet slug for one source, or null when that outlet page does not exist. */
export function builtOutletSlugForSource(sourceId?: string, sourceName?: string): string | null {
  const lookup = readBuiltOutletSlugs()
  const id = (sourceId || '').toLowerCase().trim()
  if (id && lookup.byId[id]) return lookup.byId[id]
  const nameKey = (sourceName || '').toLowerCase().replace(/\s+/g, ' ').trim()
  if (nameKey && lookup.byName[nameKey]) return lookup.byName[nameKey]
  return null
}
