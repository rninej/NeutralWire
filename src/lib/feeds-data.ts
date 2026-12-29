/**
 * feeds-data.ts — build-time reader for public/data/feeds.json.
 * Shared by /feeds/ and the three static RSS route handlers.
 */
import fs from 'node:fs'
import path from 'node:path'

const DATA_DIR = path.join(process.cwd(), 'public', 'data')

export interface FeedItem {
  id: string
  title: string
  latestSeen: number
  description: string
  link?: string
}

export interface BaseFeedEntry {
  pagePath: string
  feedPath: string
  title: string
  description: string
  count: number
  items: FeedItem[]
}

export interface OutletFeedEntry extends BaseFeedEntry {
  slug: string
  id: string
  name: string
}

export interface PairFeedEntry extends BaseFeedEntry {
  key: string
  a: { id: string; name: string; slug: string }
  b: { id: string; name: string; slug: string }
  sharedCount: number
}

export interface DateFeedEntry extends BaseFeedEntry {
  date: string
  humanDate: string
}

export interface WeekFeedEntry extends BaseFeedEntry {
  key: string
  humanRange: string
}

export interface CountryFeedEntry extends BaseFeedEntry {
  slug: string
  code: string
  name: string
}

export interface FeedCatalog {
  updatedAt: string
  outlets: OutletFeedEntry[]
  pairs: PairFeedEntry[]
  dates: DateFeedEntry[]
  weeks: WeekFeedEntry[]
  countries: CountryFeedEntry[]
}

let cached: FeedCatalog | undefined

function emptyCatalog(): FeedCatalog {
  return { updatedAt: '', outlets: [], pairs: [], dates: [], weeks: [], countries: [] }
}

export function readFeedCatalog(): FeedCatalog {
  if (cached) return cached
  try {
    const file = path.join(DATA_DIR, 'feeds.json')
    if (!fs.existsSync(file)) {
      cached = emptyCatalog()
      return cached
    }
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<FeedCatalog>
    cached = {
      updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : '',
      outlets: Array.isArray(raw?.outlets) ? raw.outlets : [],
      pairs: Array.isArray(raw?.pairs) ? raw.pairs : [],
      dates: Array.isArray(raw?.dates) ? raw.dates : [],
      weeks: Array.isArray(raw?.weeks) ? raw.weeks : [],
      countries: Array.isArray(raw?.countries) ? raw.countries : [],
    }
  } catch {
    cached = emptyCatalog()
  }
  return cached
}

export function readOutletFeed(param: string): OutletFeedEntry | null {
  const slug = param.replace(/\.xml$/i, '')
  return readFeedCatalog().outlets.find((feed) => feed.slug === slug) || null
}

export function readPairFeed(param: string): PairFeedEntry | null {
  const key = param.replace(/\.xml$/i, '')
  return readFeedCatalog().pairs.find((feed) => feed.key === key) || null
}

export function readDateFeed(param: string): DateFeedEntry | null {
  const date = param.replace(/\.xml$/i, '')
  return readFeedCatalog().dates.find((feed) => feed.date === date) || null
}

export function readWeekFeed(param: string): WeekFeedEntry | null {
  const key = param.replace(/\.xml$/i, '')
  return readFeedCatalog().weeks.find((feed) => feed.key === key) || null
}

export function readCountryFeed(param: string): CountryFeedEntry | null {
  const slug = param.replace(/\.xml$/i, '')
  return readFeedCatalog().countries.find((feed) => feed.slug === slug) || null
}


/** Byte size of the generated JSON feed catalogue, for download links. */
export function readFeedCatalogSize(): number {
  try {
    return fs.statSync(path.join(DATA_DIR, 'feeds.json')).size
  } catch {
    return 0
  }
}
