/**
 * date-archive-core.mjs — pure builder for /date and /date/<YYYY-MM-DD>.
 *
 * Every story in the snapshot is grouped by the UTC date of its latestSeen
 * timestamp. Days with no stories are skipped. Days are newest first and the
 * stories inside each day are newest first too.
 */
import { formatReportDate, utcDateKey } from './reports-core.mjs'

export const DATE_ARCHIVE_LEANS = ['left', 'center', 'right']
const STORY_ID_RE = /^[A-Za-z0-9_-]+$/
const VALID_RATINGS = new Set(DATE_ARCHIVE_LEANS)

function str(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeOutlet(raw) {
  if (!raw || typeof raw !== 'object') return null
  const name = str(raw.name) || str(raw.sourceName) || str(raw.id)
  if (!name) return null
  const rating = str(raw.rating)
  return {
    id: str(raw.id),
    name,
    rating: VALID_RATINGS.has(rating) ? rating : null,
    url: str(raw.url),
  }
}

/**
 * @param {{ stories?: unknown[] }} openData
 * @returns {{ days: { date: string, humanDate: string, storyCount: number, stories: any[] }[] }}
 */
export function buildDateArchive(openData) {
  const stories = Array.isArray(openData?.stories) ? openData.stories : []
  const byDate = new Map()

  for (const raw of stories) {
    if (!raw || typeof raw !== 'object') continue
    const id = str(raw.id)
    const title = str(raw.title)
    const latestSeen = Number(raw.latestSeen)
    if (!id || !STORY_ID_RE.test(id) || !title) continue
    if (!Number.isFinite(latestSeen) || latestSeen <= 0) continue
    const date = utcDateKey(latestSeen)
    if (!date) continue

    const outlets = []
    const seenOutlets = new Set()
    for (const item of Array.isArray(raw.outlets) ? raw.outlets : []) {
      const outlet = normalizeOutlet(item)
      if (!outlet) continue
      const key = (outlet.id || outlet.name).toLowerCase()
      if (seenOutlets.has(key)) continue
      seenOutlets.add(key)
      outlets.push(outlet)
    }

    const list = byDate.get(date) || []
    list.push({ id, title, latestSeen, outlets })
    byDate.set(date, list)
  }

  const dates = [...byDate.keys()].sort((a, b) => b.localeCompare(a))
  const days = dates.map((date) => {
    const list = [...(byDate.get(date) || [])].sort((a, b) => {
      if (a.latestSeen !== b.latestSeen) return b.latestSeen - a.latestSeen
      return a.id.localeCompare(b.id)
    })
    return {
      date,
      humanDate: formatReportDate(date),
      storyCount: list.length,
      stories: list,
    }
  })
  return { days }
}

export { utcDateKey }
