/**
 * date-archive-data.ts — build-time reader for /date and /date/<YYYY-MM-DD>.
 * Reads the small prebuilt public/data/date-archive.json. No request-time work.
 */
import { readStaticJson } from './static-data'

export type DateArchiveLean = 'left' | 'center' | 'right'

export interface DateArchiveOutlet {
  id: string
  name: string
  rating: DateArchiveLean | null
  url: string
}

export interface DateArchiveStory {
  id: string
  title: string
  latestSeen: number
  outlets: DateArchiveOutlet[]
}

export interface DateArchiveDay {
  date: string
  humanDate: string
  storyCount: number
  stories: DateArchiveStory[]
  previousDate: string | null
  nextDate: string | null
}

export interface DateArchiveData {
  updatedAt: string
  days: DateArchiveDay[]
}

export const DATE_ARCHIVE_LEAN_LABELS: Record<DateArchiveLean, string> = {
  left: 'Left',
  center: 'Centre',
  right: 'Right',
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function isDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  return !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime())
}

function normalizeStory(value: unknown): DateArchiveStory | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const id = str(raw.id)
  const title = str(raw.title)
  const latestSeen = Number(raw.latestSeen)
  if (!/^[A-Za-z0-9_-]+$/.test(id) || !title) return null
  if (!Number.isFinite(latestSeen) || latestSeen <= 0) return null
  const outlets: DateArchiveOutlet[] = []
  for (const item of Array.isArray(raw.outlets) ? raw.outlets : []) {
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    const name = str(o.name)
    if (!name) continue
    const rating = str(o.rating)
    outlets.push({
      id: str(o.id),
      name,
      rating:
        rating === 'left' || rating === 'center' || rating === 'right'
          ? rating
          : null,
      url: str(o.url),
    })
  }
  return { id, title, latestSeen, outlets }
}

function normalizeDay(value: unknown): DateArchiveDay | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const date = str(raw.date)
  if (!isDateKey(date)) return null
  const stories: DateArchiveStory[] = []
  const seen = new Set<string>()
  for (const item of Array.isArray(raw.stories) ? raw.stories : []) {
    const story = normalizeStory(item)
    if (!story || seen.has(story.id)) continue
    seen.add(story.id)
    stories.push(story)
  }
  stories.sort((a, b) => {
    if (a.latestSeen !== b.latestSeen) return b.latestSeen - a.latestSeen
    return a.id.localeCompare(b.id)
  })
  return {
    date,
    humanDate: str(raw.humanDate) || date,
    storyCount: stories.length,
    stories,
    previousDate: null,
    nextDate: null,
  }
}

let cached: DateArchiveData | undefined

/** Days are returned newest first, matching the archive index display. */
export function readDateArchive(): DateArchiveData {
  if (cached) return cached
  const raw = readStaticJson<{ updatedAt?: unknown; days?: unknown }>('date-archive.json')
  const days: DateArchiveDay[] = []
  if (Array.isArray(raw?.days)) {
    for (const item of raw.days) {
      const day = normalizeDay(item)
      if (day) days.push(day)
    }
  }
  // Work backwards from oldest to newest so previous = older, next = newer.
  days.sort((a, b) => a.date.localeCompare(b.date))
  for (let i = 0; i < days.length; i++) {
    days[i].previousDate = i > 0 ? days[i - 1].date : null
    days[i].nextDate = i + 1 < days.length ? days[i + 1].date : null
  }
  days.reverse()
  cached = {
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : '',
    days,
  }
  return cached
}

export function readDateArchiveDay(date: string): DateArchiveDay | null {
  if (!isDateKey(date)) return null
  return readDateArchive().days.find((day) => day.date === date) || null
}
