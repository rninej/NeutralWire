import { NextResponse } from 'next/server'
import { readStaticJson, readStaticManifest } from '@/lib/static-data'
import type { TopicArticle } from '@/lib/news-aggregator'
import { NEWS_SOURCES } from '@/lib/news-sources'
import { buildOutletSlugs } from '@/lib/outlet-slugs'
import {
  SITEMAP_STORY_LIMIT,
  buildSitemapEntries,
  type SitemapStory,
} from '@/lib/sitemap-entries'

/**
 * Sitemap: static pages + category pages + recent story URLs.
 *
 * Story URLs come from the live newsCache rooms (priority rooms first,
 * deduped, capped at SITEMAP_STORY_LIMIT) and the XML is cached at the
 * CDN for 1 hour, so crawler traffic costs one cheap regeneration per
 * hour per region. Firebase errors fall back to the static entries.
 *
 * URL: https://neutralwire.org/sitemap.xml
 */

export const runtime = 'nodejs'
export const dynamic = 'force-static'
export const revalidate = false

const SITE_URL = 'https://neutralwire.org'
const CDN_CACHE = 'public, s-maxage=21600, stale-while-revalidate=86400'

const CATEGORIES = [
  'relevant',
  'mycountry',
  'top',
  'world',
  'politics',
  'business',
  'technology',
  'science',
  'health',
  'sports',
  'blindspots',
] as const

const PRIORITY_ROOMS = ['top', 'relevant', 'world', 'politics', 'relevant__INT']

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function outletSlugs(): { slug: string }[] {
  const openData = readStaticJson<{ outlets?: unknown }>('open-data.json')
  const raw =
    Array.isArray(openData?.outlets) && openData.outlets.length > 0
      ? openData.outlets
      : NEWS_SOURCES.map((source) => ({
          id: source.id,
          name: source.name,
        }))
  return [...buildOutletSlugs(raw).values()].map((slug) => ({ slug }))
}

function orderRooms(keys: string[]): string[] {
  const priority = PRIORITY_ROOMS.filter((p) => keys.includes(p))
  const plain = keys.filter((k) => !PRIORITY_ROOMS.includes(k) && !k.includes('__'))
  const country = keys.filter((k) => !PRIORITY_ROOMS.includes(k) && k.includes('__'))
  return [...priority, ...plain, ...country]
}

async function recentStories(): Promise<SitemapStory[]> {
  const seen = new Set<string>()
  const stories: SitemapStory[] = []
  try {
    const keys = readStaticManifest().roomKeys || []
    const rooms = orderRooms(keys.length > 0 ? keys : PRIORITY_ROOMS)
    for (const room of rooms) {
      if (stories.length >= SITEMAP_STORY_LIMIT) break
      const payload = readStaticJson<{ updatedAt?: number; topics?: TopicArticle[] }>(`news/${room}.json`)
      const topics = payload?.topics
      if (!Array.isArray(topics)) continue
      for (const t of topics) {
        if (stories.length >= SITEMAP_STORY_LIMIT) break
        if (!t?.topicId || !t?.title || seen.has(t.topicId)) continue
        seen.add(t.topicId)
        stories.push({
          id: t.topicId,
          lastmod: t.latestSeen || t.firstSeen || undefined,
        })
      }
    }
  } catch {
    // Firebase hiccup → static entries only
  }
  return stories
}

export async function GET() {
  const stories = await recentStories()
  const outlets = outletSlugs()
  const entries = buildSitemapEntries(SITE_URL, {
    categories: CATEGORIES,
    stories,
    outlets,
    maxStories: SITEMAP_STORY_LIMIT,
  })

  let lastmod = 0
  let urls = ''
  for (const e of entries) {
    const lm = e.lastModified ? e.lastModified.getTime() : 0
    if (lm > lastmod) lastmod = lm
    urls += [
      '  <url>',
      `    <loc>${xmlEscape(e.url)}</loc>`,
      e.lastModified
        ? `    <lastmod>${e.lastModified.toISOString().replace(/\.\d{3}Z$/, 'Z')}</lastmod>`
        : '',
      e.changeFrequency ? `    <changefreq>${e.changeFrequency}</changefreq>` : '',
      e.priority !== undefined ? `    <priority>${e.priority.toFixed(1)}</priority>` : '',
      '  </url>',
    ]
      .filter(Boolean)
      .join('\n')
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`

  const etag = `"nw-sitemap-${stories.length}-${outlets.length}-${lastmod}"`

  return new NextResponse(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': CDN_CACHE,
      ETag: etag,
    },
  })
}
