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
