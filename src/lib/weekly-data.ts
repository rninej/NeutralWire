/**
 * weekly-data.ts — build-time reader for /week and /week/<ISO-week> pages.
 * Reads the small prebuilt public/data/weekly.json file. No request-time work.
 */
import { readStaticJson } from './static-data'
import { buildLeanSplit } from './lean-split.mjs'
import { formatIsoWeekRange, isoWeekStartFromKey, shiftDateKey } from './reports-core.mjs'

export type WeekLean = 'left' | 'center' | 'right'

export interface WeekLeanCounts {
  left: number
  center: number
  right: number
}

export interface WeekLeanSplit {
  counts: WeekLeanCounts
  total: number
  percents: WeekLeanCounts
}

export interface WeekDay {
  date: string
  humanDate: string
  storyCount: number
  outletCount: number
  hasPage: boolean
}

export interface WeekTopStory {
  id: string
  title: string
  latestSeen: number | null
  outletCount: number
  counts: WeekLeanCounts
  spread: number
}

export interface WeekTopOutlet {
  id: string
  name: string
  storyCount: number
  widestSpread: number
  widestStoryId: string | null
  widestStoryTitle: string | null
}

export interface WeekPairOutlet {
  id: string
  name: string
}

export interface WeekTopPair {
  a: WeekPairOutlet
  b: WeekPairOutlet
  sharedCount: number
}

export interface WeekReport {
  key: string
  year: number
  week: number
  startDate: string
  endDate: string
  humanRange: string
  headline: string
  storyCount: number
  outletCount: number
  storiesByLean: WeekLeanCounts
  leanSplit: WeekLeanSplit
  days: WeekDay[]
  topStories: WeekTopStory[]
  topOutlets: WeekTopOutlet[]
  topPairs: WeekTopPair[]
  pagePath: string
  feedPath: string
}

export interface WeeklyData {
  updatedAt: string
  weeks: WeekReport[]
}

export const WEEK_LEANS: readonly WeekLean[] = ['left', 'center', 'right']

export const WEEK_LEAN_LABELS: Record<WeekLean, string> = {
  left: 'Left',
  center: 'Centre',
  right: 'Right',
}

const WEEK_KEY_RE = /^\d{4}-W\d{2}$/

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function count(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

function leanCounts(value: unknown): WeekLeanCounts {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  return {
    left: count(raw.left),
    center: count(raw.center),
    right: count(raw.right),
  }
}

function normalizeOutlet(value: unknown): WeekPairOutlet | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const id = str(raw.id)
  const name = str(raw.name)
  if (!id && !name) return null
  return { id: id || name, name: name || id }
}

function normalizeWeek(value: unknown): WeekReport | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const key = str(raw.key)
  if (!WEEK_KEY_RE.test(key) || !isoWeekStartFromKey(key)) return null
  const startDate = str(raw.startDate) || isoWeekStartFromKey(key)
  const endDate = str(raw.endDate) || shiftDateKey(startDate, 6)
  const humanRange = str(raw.humanRange) || formatIsoWeekRange(key)
  const storyCount = count(raw.storyCount)
  const outletCount = count(raw.outletCount)
  const storiesByLean = leanCounts(raw.storiesByLean)
  const leanSplit = buildLeanSplit(storiesByLean)

  const rawDays = Array.isArray(raw.days) ? raw.days : []
  const rawDayByDate = new Map<string, Record<string, unknown>>()
  for (const item of rawDays) {
    if (!item || typeof item !== 'object') continue
    const dayRaw = item as Record<string, unknown>
    const date = str(dayRaw.date)
    if (date) rawDayByDate.set(date, dayRaw)
  }
  const days: WeekDay[] = []
  for (let offset = 0; offset < 7; offset++) {
    const date = shiftDateKey(startDate, offset)
    const dayRaw = rawDayByDate.get(date)
    const dayStoryCount = count(dayRaw?.storyCount)
    days.push({
      date,
      humanDate: str(dayRaw?.humanDate) || date,
      storyCount: dayStoryCount,
      outletCount: count(dayRaw?.outletCount),
      hasPage: dayRaw ? Boolean(dayRaw.hasPage) : false,
    })
  }

  const topStories: WeekTopStory[] = []
  if (Array.isArray(raw.topStories)) {
    for (const item of raw.topStories) {
      if (!item || typeof item !== 'object') continue
      const s = item as Record<string, unknown>
      const id = str(s.id)
      const title = str(s.title)
      if (!id || !title) continue
      const seen = Number(s.latestSeen)
      const counts = leanCounts(s.counts)
      const spread =
        Math.max(counts.left, counts.center, counts.right) -
        Math.min(counts.left, counts.center, counts.right)
      topStories.push({
        id,
        title,
        latestSeen: Number.isFinite(seen) && seen > 0 ? seen : null,
        outletCount: count(s.outletCount),
        counts,
        spread: Number.isFinite(Number(s.spread)) ? count(s.spread) : spread,
      })
    }
  }

  const topOutlets: WeekTopOutlet[] = []
  if (Array.isArray(raw.topOutlets)) {
    for (const item of raw.topOutlets) {
      if (!item || typeof item !== 'object') continue
      const o = item as Record<string, unknown>
      const id = str(o.id)
      const name = str(o.name)
      if (!id && !name) continue
      topOutlets.push({
        id: id || name,
        name: name || id,
        storyCount: count(o.storyCount),
        widestSpread: count(o.widestSpread),
        widestStoryId: str(o.widestStoryId) || null,
        widestStoryTitle: str(o.widestStoryTitle) || null,
      })
    }
  }

  const topPairs: WeekTopPair[] = []
  if (Array.isArray(raw.topPairs)) {
    for (const item of raw.topPairs) {
      if (!item || typeof item !== 'object') continue
      const p = item as Record<string, unknown>
      const a = normalizeOutlet(p.a)
      const b = normalizeOutlet(p.b)
      if (!a || !b) continue
      topPairs.push({ a, b, sharedCount: count(p.sharedCount) })
    }
  }

  const headline = str(raw.headline)
  const base = {
    key,
    year: Number(key.slice(0, 4)),
    week: Number(key.slice(6)),
    startDate,
    endDate,
    humanRange,
    headline,
    storyCount,
    outletCount,
    storiesByLean,
    leanSplit,
    days,
    topStories,
    topOutlets,
    topPairs,
    pagePath: `/week/${key}`,
    feedPath: `/feed/week/${key}.xml`,
  }
  if (!base.headline) {
    base.headline = `Week ${key} (${humanRange}): ${storyCount} ${storyCount === 1 ? 'story' : 'stories'} from ${outletCount} ${outletCount === 1 ? 'outlet' : 'outlets'}; ${leanSplit.total > 0 ? `${leanSplit.percents.left}% left, ${leanSplit.percents.center}% centre and ${leanSplit.percents.right}% right` : 'no story-lean mentions'}`
  }
  return base
}

let cached: WeeklyData | undefined

export function readWeeklyData(): WeeklyData {
  if (cached) return cached
  const raw = readStaticJson<{ updatedAt?: unknown; weeks?: unknown }>('weekly.json')
  const weeks: WeekReport[] = []
  if (Array.isArray(raw?.weeks)) {
    for (const item of raw.weeks) {
      const week = normalizeWeek(item)
      if (week) weeks.push(week)
    }
  }
  weeks.sort((a, b) => b.startDate.localeCompare(a.startDate))
  cached = {
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : '',
    weeks,
  }
  return cached
}

export function readWeeklyReport(key: string): WeekReport | null {
  if (!WEEK_KEY_RE.test(key)) return null
  return readWeeklyData().weeks.find((week) => week.key === key) || null
}
