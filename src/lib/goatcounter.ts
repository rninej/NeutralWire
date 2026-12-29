/**
 * goatcounter.ts — helpers for the cookieless GoatCounter page-view counter.
 *
 * The public site is a static GitHub Pages export, so there is no server
 * counter. GoatCounter counts page views from the browser (no cookies, no
 * personal data) and serves public aggregate counts from its counter URL.
 * The site code is public and comes from NEXT_PUBLIC_GOATCOUNTER_CODE.
 */

/**
 * Paths that must never send GoatCounter page views: the stats page,
 * counter endpoints, embed pages and extension pages. Mirrors the service
 * worker's cache bypass list.
 */
export function isGoatCounterExcludedPath(pathname: string): boolean {
  const path = pathname || '/'
  if (path === '/stats' || path.startsWith('/stats/')) return true
  if (path === '/api/stats' || path.startsWith('/api/stats/')) return true
  if (path === '/embed' || path.startsWith('/embed/')) return true
  if (path === '/extension' || path.startsWith('/extension/')) return true
  if (/(?:^|\/)(?:count|counter)(?:\/|$)/.test(path)) return true
  if (path.includes('goatcounter')) return true
  return false
}

/** Return the public GoatCounter site code, or '' when it is not configured. */
export function goatCounterCode(
  raw: string | undefined = process.env.NEXT_PUBLIC_GOATCOUNTER_CODE,
): string {
  const code = (raw || '').trim().toLowerCase()
  return /^[a-z0-9][a-z0-9-]{0,62}$/.test(code) ? code : ''
}

export interface CounterRange {
  /** First day, UTC, YYYY-MM-DD. */
  start?: string
  /** Last day, UTC, YYYY-MM-DD. */
  end?: string
}

/**
 * Public JSON counter URL for the whole site. `TOTAL` is GoatCounter's
 * special path for site totals. It needs no token.
 */
export function goatCounterCountUrl(code: string, range?: CounterRange): string {
  const base = `https://${code}.goatcounter.com/counter/TOTAL.json`
  const params = new URLSearchParams()
  if (range?.start) params.set('start', range.start)
  if (range?.end) params.set('end', range.end)
  const query = params.toString()
  return query ? `${base}?${query}` : base
}

/** Parse the { "count": "1,234" } response. Returns null when it is not a count. */
export function parseGoatCounterCount(value: unknown): number | null {
  if (!value || typeof value !== 'object') return null
  const raw = (value as { count?: unknown }).count
  if (typeof raw !== 'string' && typeof raw !== 'number') return null
  const digits = String(raw).replace(/[^0-9]/g, '')
  if (!digits) return null
  const n = Number(digits)
  return Number.isFinite(n) && n >= 0 ? n : null
}

/** UTC day key, e.g. "2026-12-29". */
export function utcDay(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10)
}

/** First UTC day of the month, e.g. "2026-12-01". */
export function utcMonthStart(date: Date = new Date()): string {
  return `${date.toISOString().slice(0, 7)}-01`
}

/** First UTC day of a period of `days` days that ends on date, e.g. last 7 days. */
export function utcDaysAgoStart(date: Date = new Date(), days: number = 7): string {
  const count = Number.isFinite(days) && days > 0 ? Math.floor(days) : 7
  const start = new Date(date.getTime())
  start.setUTCDate(start.getUTCDate() - (count - 1))
  return utcDay(start)
}
