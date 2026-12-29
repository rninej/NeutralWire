/**
 * reports-data.ts — build-time reader for /reports and /reports/<date> pages.
 * Reads the small prebuilt public/data/reports.json map. No request-time work.
 */
import { readStaticJson } from './static-data'

export type ReportLean = 'left' | 'center' | 'right'

export interface ReportLeanCounts {
  left: number
  center: number
  right: number
}

export interface ReportStory {
  id: string
  title: string
  latestSeen: number | null
  counts: ReportLeanCounts
}

export interface ReportDay {
  date: string
  humanDate: string
  headline: string
  storyCount: number
  outletCount: number
  storiesByLean: ReportLeanCounts
  topStories: ReportStory[]
  previousDate: string | null
  nextDate: string | null
}

export interface ReportsData {
  updatedAt: string
  days: ReportDay[]
}

export const REPORT_LEANS: readonly ReportLean[] = ['left', 'center', 'right']

export const REPORT_LEAN_LABELS: Record<ReportLean, string> = {
  left: 'Left',
  center: 'Centre',
  right: 'Right',
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function count(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

function leanCounts(value: unknown): ReportLeanCounts {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  return {
    left: count(raw.left),
    center: count(raw.center),
    right: count(raw.right),
  }
}

function normalizeDay(value: unknown): ReportDay | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const date = str(raw.date)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const humanDate = str(raw.humanDate) || date
  const storyCount = count(raw.storyCount)
  const outletCount = count(raw.outletCount)
  const topStories: ReportStory[] = []
  if (Array.isArray(raw.topStories)) {
    for (const item of raw.topStories) {
      if (!item || typeof item !== 'object') continue
      const s = item as Record<string, unknown>
      const id = str(s.id)
      const title = str(s.title)
      if (!id || !title) continue
      const seen = Number(s.latestSeen)
      topStories.push({
        id,
        title,
        latestSeen: Number.isFinite(seen) && seen > 0 ? seen : null,
        counts: leanCounts(s.counts),
      })
    }
  }
  return {
    date,
    humanDate,
    headline: str(raw.headline) || humanDate,
    storyCount,
    outletCount,
    storiesByLean: leanCounts(raw.storiesByLean),
    topStories,
    previousDate: str(raw.previousDate) || null,
    nextDate: str(raw.nextDate) || null,
  }
}

let cached: ReportsData | undefined

export function readReportsData(): ReportsData {
  if (cached) return cached
  const raw = readStaticJson<{ updatedAt?: unknown; days?: unknown }>('reports.json')
  const days: ReportDay[] = []
  if (Array.isArray(raw?.days)) {
    for (const item of raw.days) {
      const day = normalizeDay(item)
      if (day) days.push(day)
    }
  }
  days.sort((a, b) => a.date.localeCompare(b.date))
  cached = {
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : '',
    days,
  }
  return cached
}

export function readReportDay(date: string): ReportDay | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  return readReportsData().days.find((day) => day.date === date) || null
}

export function formatReportDateKey(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return dateKey
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
