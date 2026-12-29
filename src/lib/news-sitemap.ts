/**
 * news-sitemap.ts — pure builders for /news-sitemap.xml and /sitemap-index.xml.
 *
 * Build-time only, no runtime imports, so the XML contract can be unit-tested.
 * Google News sitemap rules:
 *   - only stories published in the last 48 hours (latestSeen = publication date)
 *   - at most 1,000 URLs per file
 *   - each URL has one <news:news> with publication, publication_date, title
 *   - optional <news:keywords> uses the outlet names covering that story
 */

export const SITE_URL = 'https://neutralwire.org'

export const NEWS_SITEMAP_WINDOW_MS = 48 * 60 * 60 * 1000
export const NEWS_SITEMAP_MAX_URLS = 1000
export const NEWS_SITEMAP_MIN_FRESH = 5
export const NEWS_SITEMAP_FALLBACK_COUNT = 20

export const NEWS_SITEMAP_PUBLICATION_NAME = 'NeutralWire'
export const NEWS_SITEMAP_LANGUAGE = 'en'

export interface NewsSitemapStory {
  id: string
  title: string
  latestSeen?: number | null
  outlets?: readonly (string | null | undefined)[] | null
}

export interface NewsSitemapSelection<T extends NewsSitemapStory = NewsSitemapStory> {
  stories: T[]
  usedFallback: boolean
  freshCount: number
  newest: number | null
  oldest: number | null
}

export interface BuiltNewsSitemap {
  xml: string
  urlCount: number
  usedFallback: boolean
  freshCount: number
  newest: number | null
  oldest: number | null
}

export function xmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** W3C datetime (YYYY-MM-DDThh:mm:ssZ) for news:publication_date and lastmod. */
export function w3cDate(ts: number): string {
  return new Date(ts).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

export function outletKeywordList(outlets: NewsSitemapStory['outlets']): string {
  if (!Array.isArray(outlets)) return ''
  const seen = new Set<string>()
  const names: string[] = []
  for (const outlet of outlets) {
    const name = typeof outlet === 'string' ? outlet.trim() : ''
    if (!name) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    names.push(name)
  }
  return names.join(', ')
}

/**
 * Select stories for the news sitemap:
 *   1. valid stories whose latestSeen is within [now - 48h, now], newest first
 *   2. cap at 1,000
 *   3. if fewer than 5 fresh stories exist, use the newest 20 overall instead
 */
export function selectNewsSitemapStories<T extends NewsSitemapStory>(
  stories: readonly T[] | null | undefined,
  now = Date.now(),
): NewsSitemapSelection<T> {
  if (!Array.isArray(stories) || stories.length === 0) {
    return { stories: [], usedFallback: false, freshCount: 0, newest: null, oldest: null }
  }

  const seen = new Set<string>()
  const valid: T[] = []
  for (const story of stories) {
    if (!story || typeof story.id !== 'string') continue
    const id = story.id.trim()
    if (!id || !/^[A-Za-z0-9_-]+$/.test(id) || seen.has(id)) continue
    const title = typeof story.title === 'string' ? story.title.trim() : ''
    if (!title) continue
    const ts = Number(story.latestSeen)
    if (!Number.isFinite(ts) || ts <= 0) continue
    seen.add(id)
    valid.push({ ...story, id, title, latestSeen: ts })
  }

  valid.sort((a, b) => {
    const at = Number(a.latestSeen)
    const bt = Number(b.latestSeen)
    if (at !== bt) return bt - at
    return a.id.localeCompare(b.id)
  })

  const cutoff = now - NEWS_SITEMAP_WINDOW_MS
  const fresh = valid.filter((story) => {
    const ts = Number(story.latestSeen)
    return ts >= cutoff && ts <= now
  })

  const usedFallback = fresh.length < NEWS_SITEMAP_MIN_FRESH
  const selected = usedFallback
    ? valid.slice(0, NEWS_SITEMAP_FALLBACK_COUNT)
    : fresh.slice(0, NEWS_SITEMAP_MAX_URLS)

  return {
    stories: selected,
    usedFallback,
    freshCount: fresh.length,
    newest: selected.length > 0 ? Number(selected[0].latestSeen) : null,
    oldest: selected.length > 0 ? Number(selected[selected.length - 1].latestSeen) : null,
  }
}

export function buildNewsSitemapXml(
  stories: readonly NewsSitemapStory[] | null | undefined,
  now = Date.now(),
  siteUrl = SITE_URL,
): BuiltNewsSitemap {
  const base = siteUrl.replace(/\/+$/, '')
  const selection = selectNewsSitemapStories(stories, now)

  const urls = selection.stories
    .map((story) => {
      const loc = `${base}/story/${encodeURIComponent(story.id)}`
      const ts = Number(story.latestSeen)
      const keywords = outletKeywordList(story.outlets)
      return [
        '  <url>',
        `    <loc>${xmlEscape(loc)}</loc>`,
        '    <news:news>',
        '      <news:publication>',
        `        <news:name>${NEWS_SITEMAP_PUBLICATION_NAME}</news:name>`,
        `        <news:language>${NEWS_SITEMAP_LANGUAGE}</news:language>`,
        '      </news:publication>',
        `      <news:publication_date>${w3cDate(ts)}</news:publication_date>`,
        `      <news:title>${xmlEscape(story.title)}</news:title>`,
        keywords ? `      <news:keywords>${xmlEscape(keywords)}</news:keywords>` : '',
        '    </news:news>',
        '  </url>',
      ]
        .filter(Boolean)
        .join('\n')
    })
    .join('\n')

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">',
    urls,
    '</urlset>',
  ]
    .filter((line, index, lines) => line !== '' || index === 0 || index === lines.length - 1)
    .join('\n')

  return {
    xml,
    urlCount: selection.stories.length,
    usedFallback: selection.usedFallback,
    freshCount: selection.freshCount,
    newest: selection.newest,
    oldest: selection.oldest,
  }
}

export interface SitemapIndexEntry {
  loc: string
  lastmod: number
}

export function buildSitemapIndexXml(
  sitemaps: readonly SitemapIndexEntry[],
  siteUrl = SITE_URL,
): string {
  const base = siteUrl.replace(/\/+$/, '')
  const entries = sitemaps
    .map((sitemap) => {
      const loc = /^https?:\/\//i.test(sitemap.loc)
        ? sitemap.loc
        : `${base}/${sitemap.loc.replace(/^\/+/, '')}`
      return [
        '  <sitemap>',
        `    <loc>${xmlEscape(loc)}</loc>`,
        `    <lastmod>${w3cDate(sitemap.lastmod)}</lastmod>`,
        '  </sitemap>',
      ].join('\n')
    })
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</sitemapindex>`
}
