import fs from 'node:fs'
import path from 'node:path'
import type { TopicArticle } from '@/lib/news-aggregator'
import type { SubtopicNavMode } from '@/lib/home-flags'
import type { PopupMode } from '@/lib/popup-mode'

/**
 * Server-side (build-time) readers for the static snapshot in public/data.
 * Every page that calls these is pre-rendered at build (force-static), so
 * no request-time function or Firebase read happens on a visit.
 */
const DATA_DIR = path.join(process.cwd(), 'public', 'data')

export function readStaticJson<T>(rel: string): T | null {
  try {
    const file = path.join(DATA_DIR, rel)
    if (!fs.existsSync(file)) return null
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T
  } catch {
    return null
  }
}

export interface StaticFlags {
  initialSubtopicNav: SubtopicNavMode
  popupSystem: PopupMode
  videoWatch: boolean
  videoPreview: boolean
  meshRelay: boolean
  userCron: boolean
  notifRaiseFix: boolean
  smartPersonalization: boolean
}

export function readStaticFlags(): StaticFlags {
  const stored = readStaticJson<Partial<StaticFlags>>('flags.json') || {}
  return {
    initialSubtopicNav: stored.initialSubtopicNav || 'cards',
    popupSystem: stored.popupSystem || 'smart',
    videoWatch: stored.videoWatch !== false,
    videoPreview: stored.videoPreview === true,
    meshRelay: stored.meshRelay !== false,
    userCron: stored.userCron !== false,
    notifRaiseFix: stored.notifRaiseFix !== false,
    smartPersonalization: stored.smartPersonalization !== false,
  }
}

export interface StaticManifest {
  updatedAt?: string
  roomKeys?: string[]
  storyIds?: string[]
  topicCount?: number
}

export function readStaticManifest(): StaticManifest {
  return readStaticJson<StaticManifest>('manifest.json') || {}
}

export interface StaticStory {
  topic: TopicArticle & { archivedAt?: number }
  storedSummary: string | null
}

export function readStaticStory(id: string): StaticStory | null {
  if (!/^[A-Za-z0-9_-]+$/.test(id)) return null
  return readStaticJson<StaticStory>(`stories/${id}.json`)
}

export interface StoryIndexItem {
  id: string
  title: string
  latestSeen: number | null
  outlets?: string[]
}

function outletNames(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const names: string[] = []
  for (const item of raw) {
    let name = ''
    if (typeof item === 'string') {
      name = item
    } else if (item && typeof item === 'object') {
      const obj = item as { name?: unknown; sourceName?: unknown }
      if (typeof obj.name === 'string') name = obj.name
      else if (typeof obj.sourceName === 'string') name = obj.sourceName
    }
    name = name.trim()
    if (!name) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    names.push(name)
  }
  return names
}

/**
 * Build-time index of the story snapshots, with title and latestSeen.
 * Prefers the small open-data story summaries; falls back to the story files
 * for any id only present in the manifest. Keeps manifest order as the
 * allowed set so stale extra files cannot leak into the build.
 */
export function readStoryIndex(): StoryIndexItem[] {
  const manifest = readStaticManifest()
  const manifestIds = Array.isArray(manifest.storyIds)
    ? manifest.storyIds.filter(
        (id): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id),
      )
    : []
  const allowed = manifestIds.length > 0 ? new Set(manifestIds) : null
  const openData = readStaticJson<{ stories?: unknown }>('open-data.json')
  const out: StoryIndexItem[] = []
  const seen = new Set<string>()

  if (Array.isArray(openData?.stories)) {
    for (const raw of openData.stories) {
      if (!raw || typeof raw !== 'object') continue
      const s = raw as {
        id?: unknown
        title?: unknown
        latestSeen?: unknown
        outlets?: unknown
      }
      const id = typeof s.id === 'string' ? s.id.trim() : ''
      if (!id || !/^[A-Za-z0-9_-]+$/.test(id) || seen.has(id)) continue
      if (allowed && !allowed.has(id)) continue
      const title = typeof s.title === 'string' ? s.title.trim() : ''
      if (!title) continue
      const n = Number(s.latestSeen)
      out.push({
        id,
        title,
        latestSeen: Number.isFinite(n) && n > 0 ? n : null,
        outlets: outletNames(s.outlets),
      })
      seen.add(id)
    }
  }

  for (const id of manifestIds) {
    if (seen.has(id)) continue
    const story = readStaticStory(id)
    const title = story?.topic?.title?.trim() || ''
    if (!story || !title) continue
    const n = Number(story.topic.latestSeen)
    const articles = (story.topic as { articles?: unknown }).articles
    out.push({
      id,
      title,
      latestSeen: Number.isFinite(n) && n > 0 ? n : null,
      outlets: outletNames(articles),
    })
    seen.add(id)
  }

  return out
}
