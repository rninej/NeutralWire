import { NextResponse } from 'next/server'
import { readStaticJson } from '@/lib/static-data'
import { readBuiltStoryPages } from '@/lib/built-story-pages'
import { NEWS_SOURCES } from '@/lib/news-sources'
import { buildOutletSlugs } from '@/lib/outlet-slugs'
import { readCompareData } from '@/lib/compare-data'
import { readReportsData } from '@/lib/reports-data'
import { readWeeklyData } from '@/lib/weekly-data'
import { readDateArchive } from '@/lib/date-archive-data'
import { readHubCatalog } from '@/lib/hubs-data'
import {
  SITEMAP_MAX_URLS,
  SITEMAP_STORY_LIMIT,
  buildSitemapEntries,
  type SitemapStory,
} from '@/lib/sitemap-entries'

/**
 * Sitemap: static pages + category pages + every built story page.
 *
 * Story URLs come from the same newest-first story list the static build
 * pre-renders, capped at SITEMAP_STORY_LIMIT, with a real lastmod from
 * latestSeen. Built once at build time — no request-time Firebase reads.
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

function storyEntries(): SitemapStory[] {
  return readBuiltStoryPages().slice(0, SITEMAP_STORY_LIMIT).map((story) => ({
    id: story.id,
    lastmod: story.latestSeen || undefined,
  }))
}

export async function GET() {
  const stories = storyEntries()
  const outlets = outletSlugs()
  const comparePairs = readCompareData().pairs.map((pair) => pair.key)
  const reportDates = readReportsData().days.map((day) => day.date)
  const weekKeys = readWeeklyData().weeks.map((week) => week.key)
  const dateDates = readDateArchive().days.map((day) => day.date)
  const hubs = readHubCatalog()
  const countrySlugs = hubs.countries.map((hub) => hub.slug)
  const topicSlugs = hubs.topics.map((hub) => hub.slug)
  const entries = buildSitemapEntries(SITE_URL, {
    categories: CATEGORIES,
    stories,
    outlets,
    comparePairs,
    compareEmbedPairs: comparePairs,
    reportDates,
    weekKeys,
    dateDates,
    countrySlugs,
    topicSlugs,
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

  if (entries.length >= SITEMAP_MAX_URLS) {
    throw new Error(
      `sitemap would contain ${entries.length} URLs, over the ${SITEMAP_MAX_URLS} per-file limit`,
    )
  }

  const etag = `"nw-sitemap-${stories.length}-${outlets.length}-${comparePairs.length}-${comparePairs.length}-${reportDates.length}-${weekKeys.length}-${dateDates.length}-${countrySlugs.length}-${topicSlugs.length}-${lastmod}"`

  return new NextResponse(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': CDN_CACHE,
      ETag: etag,
    },
  })
}
