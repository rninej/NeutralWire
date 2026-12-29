/**
 * reports-core.mjs — pure builder for the daily coverage reports.
 *
 * One report day covers stories whose latestSeen falls on that UTC date.
 * The window is the latest 30 calendar days that end at the newest story
 * date in the snapshot. Days with no dated stories are skipped.
 */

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
  const computed = { left: 0, center: 0, right: 0 }
  for (const outlet of outlets) {
    if (!outlet || typeof outlet !== 'object') continue
    const key = str(outlet.id) || str(outlet.name) || str(outlet.sourceName)
    if (key) outletKeys.add(key.toLowerCase())
    const rating = str(outlet.rating)
    if (VALID_RATINGS.has(rating)) computed[rating] += 1
  }
  const stored = leanCounts(raw.counts)
  const hasStored = REPORT_LEANS.some((lean) => stored[lean] > 0)
  const counts = REPORT_LEANS.some((lean) => computed[lean] > 0)
    ? computed
    : hasStored
      ? stored
      : computed

  return { id, title, latestSeen, date, counts, outletKeys }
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
