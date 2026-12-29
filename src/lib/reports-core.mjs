/**
 * reports-core.mjs — pure builder for the daily coverage reports.
 *
 * One report day covers stories whose latestSeen falls on that UTC date.
 * The window is the latest 30 calendar days that end at the newest story
 * date in the snapshot. Days with no dated stories are skipped.
 */

import { buildLeanSplit } from './lean-split.mjs'

export const REPORT_DAY_LIMIT = 30
export const REPORT_TOP_STORY_LIMIT = 5
export const REPORT_LEANS = ['left', 'center', 'right']

const STORY_ID_RE = /^[A-Za-z0-9_-]+$/
const VALID_RATINGS = new Set(REPORT_LEANS)

function str(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function timestamp(value) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : null
}

export function utcDateKey(ms) {
  if (!Number.isFinite(ms)) return ''
  try {
    return new Date(ms).toISOString().slice(0, 10)
  } catch {
    return ''
  }
}

export function shiftDateKey(dateKey, delta) {
  const base = new Date(`${dateKey}T00:00:00Z`)
  if (Number.isNaN(base.getTime())) return ''
  base.setUTCDate(base.getUTCDate() + delta)
  return base.toISOString().slice(0, 10)
}

export function formatReportDate(dateKey) {
  const date = new Date(`${dateKey}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return dateKey
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export function reportHeadline(dateKey, outletCount) {
  const count = Math.max(0, Math.floor(Number(outletCount) || 0))
  const word = count === 1 ? 'outlet' : 'outlets'
  const verb = count === 1 ? 'splits' : 'split'
  return `How ${count} ${word} ${verb} the news on ${formatReportDate(dateKey)}`
}

function leanCounts(value) {
  const out = { left: 0, center: 0, right: 0 }
  if (!value || typeof value !== 'object') return out
  for (const lean of REPORT_LEANS) {
    const n = Number(value[lean])
    if (Number.isFinite(n) && n > 0) out[lean] = Math.floor(n)
  }
  return out
}

function normalizeStory(raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = str(raw.id)
  const title = str(raw.title)
  if (!id || !STORY_ID_RE.test(id) || !title) return null
  const latestSeen = timestamp(raw.latestSeen)
  if (!latestSeen) return null
  const date = utcDateKey(latestSeen)
  if (!date) return null

  const outlets = Array.isArray(raw.outlets) ? raw.outlets : []
  const outletKeys = new Set()
  const outletRecords = []
  const seenOutletRecords = new Set()
  const computed = { left: 0, center: 0, right: 0 }
  for (const outlet of outlets) {
    if (!outlet || typeof outlet !== 'object') continue
    const key = str(outlet.id) || str(outlet.name) || str(outlet.sourceName)
    const lowerKey = key.toLowerCase()
    if (key) outletKeys.add(lowerKey)
    const rating = str(outlet.rating)
    if (VALID_RATINGS.has(rating)) computed[rating] += 1
    if (lowerKey && !seenOutletRecords.has(lowerKey)) {
      seenOutletRecords.add(lowerKey)
      outletRecords.push({
        id: str(outlet.id) || str(outlet.sourceName) || key,
        name: str(outlet.name) || str(outlet.sourceName) || str(outlet.id) || key,
        rating: VALID_RATINGS.has(rating) ? rating : null,
        key: lowerKey,
      })
    }
  }
  const stored = leanCounts(raw.counts)
  const hasStored = REPORT_LEANS.some((lean) => stored[lean] > 0)
  const counts = REPORT_LEANS.some((lean) => computed[lean] > 0)
    ? computed
    : hasStored
      ? stored
      : computed

  return { id, title, latestSeen, date, counts, outletKeys, outlets: outletRecords }
}

function spreadOf(counts) {
  const values = REPORT_LEANS.map((lean) => counts[lean] || 0)
  return Math.max(...values) - Math.min(...values)
}

function totalOf(counts) {
  return REPORT_LEANS.reduce((sum, lean) => sum + (counts[lean] || 0), 0)
}

/**
 * Build the daily report dataset from the open-data document.
 * @param {{ stories?: unknown[] }} openData
 * @param {{ days?: number, topStories?: number }} [options]
 */
export function buildDailyReports(openData, { days = REPORT_DAY_LIMIT, topStories = REPORT_TOP_STORY_LIMIT } = {}) {
  const windowDays = Math.max(1, Math.floor(Number(days) || REPORT_DAY_LIMIT))
  const topLimit = Math.max(0, Math.floor(Number(topStories) || REPORT_TOP_STORY_LIMIT))
  const stories = Array.isArray(openData?.stories) ? openData.stories : []

  const normalized = []
  for (const raw of stories) {
    const story = normalizeStory(raw)
    if (story) normalized.push(story)
  }
  if (normalized.length === 0) return { days: [] }

  const endDate = normalized.reduce(
    (max, story) => (story.date > max ? story.date : max),
    normalized[0].date,
  )
  const startDate = shiftDateKey(endDate, -(windowDays - 1))

  const byDate = new Map()
  for (const story of normalized) {
    if (story.date < startDate || story.date > endDate) continue
    const list = byDate.get(story.date) || []
    list.push(story)
    byDate.set(story.date, list)
  }

  const dates = [...byDate.keys()].sort()
  const rows = dates.map((date) => {
    const list = byDate.get(date) || []
    const allOutlets = new Set()
    const storiesByLean = { left: 0, center: 0, right: 0 }
    for (const story of list) {
      for (const key of story.outletKeys) allOutlets.add(key)
      for (const lean of REPORT_LEANS) {
        if (story.counts[lean] > 0) storiesByLean[lean] += 1
      }
    }
    const top = [...list]
      .sort((a, b) => {
        const spread = spreadOf(b.counts) - spreadOf(a.counts)
        if (spread !== 0) return spread
        const total = totalOf(b.counts) - totalOf(a.counts)
        if (total !== 0) return total
        if (a.latestSeen !== b.latestSeen) return b.latestSeen - a.latestSeen
        return a.id.localeCompare(b.id)
      })
      .slice(0, topLimit)
      .map((story) => ({
        id: story.id,
        title: story.title,
        latestSeen: story.latestSeen,
        counts: story.counts,
      }))

    const outletCount = allOutlets.size
    return {
      date,
      humanDate: formatReportDate(date),
      headline: reportHeadline(date, outletCount),
      storyCount: list.length,
      outletCount,
      storiesByLean,
      topStories: top,
      previousDate: null,
      nextDate: null,
    }
  })

  for (let i = 0; i < rows.length; i++) {
    rows[i].previousDate = i > 0 ? rows[i - 1].date : null
    rows[i].nextDate = i + 1 < rows.length ? rows[i + 1].date : null
  }
  return { days: rows }
}


const ISO_WEEK_RE = /^(\d{4})-W(\d{2})$/

function parseDateKey(dateKey) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) return null
  const date = new Date(`${dateKey}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? null : date
}

/** ISO 8601 week key for a UTC date, e.g. "2026-W53". */
export function isoWeekKey(dateKey) {
  const date = parseDateKey(dateKey)
  if (!date) return ''
  const day = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

/** Monday date key for the ISO week that contains dateKey. */
export function isoWeekStartKey(dateKey) {
  const date = parseDateKey(dateKey)
  if (!date) return ''
  const day = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() - (day - 1))
  return utcDateKey(date.getTime())
}

/** Sunday date key for the ISO week that contains dateKey. */
export function isoWeekEndKey(dateKey) {
  const start = isoWeekStartKey(dateKey)
  return start ? shiftDateKey(start, 6) : ''
}

/** Monday date key for an ISO week key such as "2026-W53". */
export function isoWeekStartFromKey(weekKey) {
  const match = ISO_WEEK_RE.exec(String(weekKey || ''))
  if (!match) return ''
  const year = Number(match[1])
  const week = Number(match[2])
  if (!Number.isInteger(year) || !Number.isInteger(week) || week < 1 || week > 53) return ''
  const jan4 = new Date(Date.UTC(year, 0, 4))
  const jan4Day = jan4.getUTCDay() || 7
  const week1Monday = new Date(jan4)
  week1Monday.setUTCDate(jan4.getUTCDate() - (jan4Day - 1))
  const start = new Date(week1Monday)
  start.setUTCDate(week1Monday.getUTCDate() + (week - 1) * 7)
  const key = utcDateKey(start.getTime())
  return isoWeekKey(key) === weekKey ? key : ''
}

/** Human date range for an ISO week key, e.g. "28 December 2026 – 3 January 2027". */
export function formatIsoWeekRange(weekKey) {
  const start = isoWeekStartFromKey(weekKey)
  if (!start) return String(weekKey || '')
  return `${formatReportDate(start)} – ${formatReportDate(shiftDateKey(start, 6))}`
}

/** Plain-English headline with real numbers, used in the page title and description. */
export function weekHeadline(week) {
  const stories = `${week.storyCount} ${week.storyCount === 1 ? 'story' : 'stories'}`
  const outlets = `${week.outletCount} ${week.outletCount === 1 ? 'outlet' : 'outlets'}`
  const split = week.leanSplit?.total > 0
    ? `${week.leanSplit.percents.left}% left, ${week.leanSplit.percents.center}% centre and ${week.leanSplit.percents.right}% right`
    : 'no story-lean mentions'
  return `Week ${week.key} (${week.humanRange}): ${stories} from ${outlets}; ${split}`
}

/**
 * Build ISO-week reports from the same 30-day window and story matching as the
 * daily reports. Each week has seven day rows and totals from the same stories.
 */
export function buildWeeklyReports(
  openData,
  { days = REPORT_DAY_LIMIT, topStories = REPORT_TOP_STORY_LIMIT, topOutlets = 5, topPairs = 5 } = {},
) {
  const windowDays = Math.max(1, Math.floor(Number(days) || REPORT_DAY_LIMIT))
  const storyLimit = Math.max(0, Math.floor(Number(topStories) || REPORT_TOP_STORY_LIMIT))
  const outletLimit = Math.max(0, Math.floor(Number(topOutlets) || 5))
  const pairLimit = Math.max(0, Math.floor(Number(topPairs) || 5))
  const rawStories = Array.isArray(openData?.stories) ? openData.stories : []

  const normalized = []
  for (const raw of rawStories) {
    const story = normalizeStory(raw)
    if (story) normalized.push(story)
  }
  if (normalized.length === 0) return { weeks: [] }

  const endDate = normalized.reduce(
    (max, story) => (story.date > max ? story.date : max),
    normalized[0].date,
  )
  const startDate = shiftDateKey(endDate, -(windowDays - 1))
  const windowStories = normalized.filter((story) => story.date >= startDate && story.date <= endDate)
  const daily = buildDailyReports(openData, { days: windowDays, topStories: 0 })
  const dayByDate = new Map(daily.days.map((day) => [day.date, day]))

  const byWeek = new Map()
  for (const story of windowStories) {
    const key = isoWeekKey(story.date)
    if (!key) continue
    const list = byWeek.get(key) || []
    list.push(story)
    byWeek.set(key, list)
  }

  const weeks = []
  for (const [key, list] of byWeek) {
    const start = isoWeekStartFromKey(key)
    if (!start) continue
    const end = shiftDateKey(start, 6)
    const humanRange = `${formatReportDate(start)} – ${formatReportDate(end)}`
    const allOutlets = new Set()
    const storiesByLean = { left: 0, center: 0, right: 0 }
    const outletStats = new Map()
    const pairMap = new Map()

    for (const story of list) {
      for (const outletKey of story.outletKeys) allOutlets.add(outletKey)
      for (const lean of REPORT_LEANS) {
        if (story.counts[lean] > 0) storiesByLean[lean] += 1
      }
      const spread = spreadOf(story.counts)
      for (const outlet of story.outlets) {
        if (!outlet.key) continue
        let stat = outletStats.get(outlet.key)
        if (!stat) {
          stat = {
            id: outlet.id,
            name: outlet.name,
            storyCount: 0,
            widestSpread: 0,
            widestStoryId: null,
            widestStoryTitle: null,
          }
          outletStats.set(outlet.key, stat)
        }
        stat.storyCount += 1
        if (
          spread > stat.widestSpread ||
          (spread === stat.widestSpread && story.latestSeen > (stat.widestStorySeen ?? 0))
        ) {
          stat.widestSpread = spread
          stat.widestStoryId = story.id
          stat.widestStoryTitle = story.title
          stat.widestStorySeen = story.latestSeen
        }
      }

      const uniqueOutlets = [...new Map(story.outlets.map((outlet) => [outlet.key, outlet])).values()]
      for (let i = 0; i < uniqueOutlets.length; i++) {
        for (let j = i + 1; j < uniqueOutlets.length; j++) {
          const first = uniqueOutlets[i]
          const second = uniqueOutlets[j]
          const a = first.key <= second.key ? first : second
          const b = first.key <= second.key ? second : first
          const pairKey = `${a.key}\u0000${b.key}`
          let pair = pairMap.get(pairKey)
          if (!pair) {
            pair = {
              a: { id: a.id, name: a.name },
              b: { id: b.id, name: b.name },
              sharedCount: 0,
            }
            pairMap.set(pairKey, pair)
          }
          pair.sharedCount += 1
        }
      }
    }

    const top = [...list]
      .sort((a, b) => {
        const outletDiff = b.outletKeys.size - a.outletKeys.size
        if (outletDiff !== 0) return outletDiff
        const spreadDiff = spreadOf(b.counts) - spreadOf(a.counts)
        if (spreadDiff !== 0) return spreadDiff
        if (a.latestSeen !== b.latestSeen) return b.latestSeen - a.latestSeen
        return a.id.localeCompare(b.id)
      })
      .slice(0, storyLimit)
      .map((story) => ({
        id: story.id,
        title: story.title,
        latestSeen: story.latestSeen,
        outletCount: story.outletKeys.size,
        counts: story.counts,
        spread: spreadOf(story.counts),
      }))

    const topOutletRows = [...outletStats.values()]
      .map(({ widestStorySeen: _seen, ...rest }) => rest)
      .sort((a, b) => {
        if (a.widestSpread !== b.widestSpread) return b.widestSpread - a.widestSpread
        if (a.storyCount !== b.storyCount) return b.storyCount - a.storyCount
        const nameDiff = a.name.localeCompare(b.name)
        if (nameDiff !== 0) return nameDiff
        return a.id.localeCompare(b.id)
      })
      .slice(0, outletLimit)

    const topPairRows = [...pairMap.values()]
      .filter((pair) => pair.sharedCount >= 2)
      .sort((a, b) => {
        if (a.sharedCount !== b.sharedCount) return b.sharedCount - a.sharedCount
        const an = `${a.a.name} vs ${a.b.name}`
        const bn = `${b.a.name} vs ${b.b.name}`
        return an.localeCompare(bn)
      })
      .slice(0, pairLimit)

    const weekDays = []
    for (let offset = 0; offset < 7; offset++) {
      const date = shiftDateKey(start, offset)
      const day = dayByDate.get(date)
      weekDays.push({
        date,
        humanDate: formatReportDate(date),
        storyCount: day ? day.storyCount : 0,
        outletCount: day ? day.outletCount : 0,
        hasPage: Boolean(day),
      })
    }

    const storyCount = list.length
    const outletCount = allOutlets.size
    const leanSplit = buildLeanSplit(storiesByLean)
    const baseWeek = {
      key,
      year: Number(key.slice(0, 4)),
      week: Number(key.slice(6)),
      startDate: start,
      endDate: end,
      humanRange,
      storyCount,
      outletCount,
      storiesByLean,
      leanSplit,
      days: weekDays,
      topStories: top,
      topOutlets: topOutletRows,
      topPairs: topPairRows,
      pagePath: `/week/${key}`,
      feedPath: `/feed/week/${key}.xml`,
      stories: [...list]
        .sort((a, b) => {
          if (a.latestSeen !== b.latestSeen) return b.latestSeen - a.latestSeen
          return a.id.localeCompare(b.id)
        })
        .map((story) => ({
          id: story.id,
          title: story.title,
          latestSeen: story.latestSeen,
          outletCount: story.outletKeys.size,
          counts: story.counts,
        })),
    }
    baseWeek.headline = weekHeadline(baseWeek)
    weeks.push(baseWeek)
  }

  weeks.sort((a, b) => b.startDate.localeCompare(a.startDate))
  return { weeks }
}

export { ISO_WEEK_RE }
