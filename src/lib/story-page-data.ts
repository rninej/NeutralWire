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

const DATA_DIR = path.join(process.cwd(), 'public', 'data')
const STORY_ID_RE = /^[A-Za-z0-9_-]+$/

export interface StoryPageRecord {
  topic: TopicArticle & { archivedAt?: number }
  storedSummary: string | null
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
 * Newest-first story ids selected for static story pages (max 1000).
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
