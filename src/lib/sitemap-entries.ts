/**
 * sitemap-entries.ts — pure builder for /sitemap.xml entries.
 * Kept free of Firebase/Next imports so it can be unit-tested with bun test.
 */

import { STORY_PAGE_LIMIT } from './story-pages'
import { ALL_STORIES_PER_PAGE, allStoriesPageCount } from './all-stories'

/** Maximum URLs in one sitemap file (the sitemap protocol limit). */
export const SITEMAP_MAX_URLS = 50_000

/** Story URL budget; matches the story page selection ceiling. */
export const SITEMAP_STORY_LIMIT = STORY_PAGE_LIMIT

export interface SitemapStory {
  id: string
  lastmod?: number
}

export interface SitemapEntry {
  url: string
  lastModified?: Date
  changeFrequency?:
    | 'always'
    | 'hourly'
    | 'daily'
    | 'weekly'
    | 'monthly'
    | 'yearly'
    | 'never'
  priority?: number
}

export function buildSitemapEntries(
  siteUrl: string,
  opts: {
    categories: readonly string[]
    stories: readonly SitemapStory[]
    outlets?: readonly { slug?: string }[]
    comparePairs?: readonly (string | { pair?: unknown; key?: unknown })[]
    compareEmbedPairs?: readonly (string | { pair?: unknown; key?: unknown })[]
    reportDates?: readonly string[]
    weekKeys?: readonly (string | { key?: unknown })[]
    dateDates?: readonly string[]
    countrySlugs?: readonly (string | { slug?: unknown })[]
    topicSlugs?: readonly (string | { slug?: unknown })[]
    now?: Date
    maxStories?: number
  },
): SitemapEntry[] {
  const base = siteUrl.replace(/\/+$/, '')
  const now = opts.now ?? new Date()
  const max = opts.maxStories ?? SITEMAP_STORY_LIMIT
  const entries: SitemapEntry[] = []

  entries.push({
    url: base,
    lastModified: now,
    changeFrequency: 'hourly',
    priority: 1.0,
  })
  entries.push({
    url: `${base}/about`,
    changeFrequency: 'monthly',
    priority: 0.5,
  })
  entries.push({
    url: `${base}/method`,
    lastModified: now,
    changeFrequency: 'monthly',
    priority: 0.6,
  })
  entries.push({
    url: `${base}/cite`,
    lastModified: now,
    changeFrequency: 'monthly',
    priority: 0.6,
  })
  entries.push({
    url: `${base}/llms.txt`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.4,
  })
  entries.push({
    url: `${base}/llms-full.txt`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.4,
  })
  entries.push({
    url: `${base}/privacy`,
    changeFrequency: 'yearly',
    priority: 0.3,
  })
  entries.push({
    url: `${base}/data`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.5,
  })
  entries.push({
    url: `${base}/feeds`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.6,
  })
  entries.push({
    url: `${base}/feeds/neutralwire.opml`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.5,
  })
  entries.push({
    url: `${base}/countries`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.7,
  })
  entries.push({
    url: `${base}/topics`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.7,
  })
  const seenCountrySlugs = new Set<string>()
  for (const entry of opts.countrySlugs ?? []) {
    const slug =
      typeof entry === 'string'
        ? entry.trim()
        : entry && typeof entry === 'object'
          ? (typeof entry.slug === 'string' ? entry.slug.trim() : '')
          : ''
    if (!/^[a-z0-9-]+$/.test(slug) || seenCountrySlugs.has(slug)) continue
    seenCountrySlugs.add(slug)
    entries.push({
      url: `${base}/country/${slug}`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.6,
    })
  }
  const seenTopicSlugs = new Set<string>()
  for (const entry of opts.topicSlugs ?? []) {
    const slug =
      typeof entry === 'string'
        ? entry.trim()
        : entry && typeof entry === 'object'
          ? (typeof entry.slug === 'string' ? entry.slug.trim() : '')
          : ''
    if (!/^[a-z0-9-]+$/.test(slug) || seenTopicSlugs.has(slug)) continue
    seenTopicSlugs.add(slug)
    entries.push({
      url: `${base}/topic/${slug}`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.6,
    })
  }
  entries.push({
    url: `${base}/free-ground-news-alternative`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.8,
  })
  entries.push({
    url: `${base}/compare-left-centre-right-news`,
    lastModified: now,
    changeFrequency: 'daily',
    priority: 0.8,
  })
  entries.push({
    url: `${base}/alternatives`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.8,
  })
  entries.push({
    url: `${base}/outlets`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.8,
  })
  entries.push({
    url: `${base}/media-bias-chart`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.8,
  })
  entries.push({
    url: `${base}/compare`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.7,
  })

  const seenComparePairs = new Set<string>()
  for (const entry of opts.comparePairs ?? []) {
    const key =
      typeof entry === 'string'
        ? entry.trim()
        : entry && typeof entry === 'object'
          ? (typeof entry.pair === 'string' ? entry.pair.trim() : typeof entry.key === 'string' ? entry.key.trim() : '')
          : ''
    if (!/^[a-z0-9-]+-vs-[a-z0-9-]+$/.test(key) || seenComparePairs.has(key)) continue
    seenComparePairs.add(key)
    entries.push({
      url: `${base}/compare/${encodeURIComponent(key)}`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.6,
    })
  }
  const seenCompareEmbedPairs = new Set<string>()
  for (const entry of opts.compareEmbedPairs ?? []) {
    const key =
      typeof entry === 'string'
        ? entry.trim()
        : entry && typeof entry === 'object'
          ? (typeof entry.pair === 'string' ? entry.pair.trim() : typeof entry.key === 'string' ? entry.key.trim() : '')
          : ''
    if (!/^[a-z0-9-]+-vs-[a-z0-9-]+$/.test(key) || seenCompareEmbedPairs.has(key)) continue
    seenCompareEmbedPairs.add(key)
    entries.push({
      url: `${base}/embed/compare/${encodeURIComponent(key)}`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.4,
    })
  }
  entries.push({
    url: `${base}/reports`,
    lastModified: now,
    changeFrequency: 'daily',
    priority: 0.7,
  })
  const seenReportDates = new Set<string>()
  for (const raw of opts.reportDates ?? []) {
    const date = typeof raw === 'string' ? raw.trim() : ''
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || seenReportDates.has(date)) continue
    const parsed = new Date(`${date}T00:00:00Z`)
    if (Number.isNaN(parsed.getTime())) continue
    seenReportDates.add(date)
    entries.push({
      url: `${base}/reports/${date}`,
      lastModified: parsed,
      changeFrequency: 'weekly',
      priority: 0.6,
    })
  }
  entries.push({
    url: `${base}/week`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.7,
  })
  const seenWeekKeys = new Set<string>()
  for (const raw of opts.weekKeys ?? []) {
    const key =
      typeof raw === 'string'
        ? raw.trim()
        : raw && typeof raw === 'object'
          ? (typeof raw.key === 'string' ? raw.key.trim() : '')
          : ''
    if (!/^\d{4}-W\d{2}$/.test(key) || seenWeekKeys.has(key)) continue
    seenWeekKeys.add(key)
    entries.push({
      url: `${base}/week/${key}`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.6,
    })
    entries.push({
      url: `${base}/feed/week/${key}.xml`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.4,
    })
  }
  entries.push({
    url: `${base}/date`,
    lastModified: now,
    changeFrequency: 'daily',
    priority: 0.7,
  })
  const seenDateDates = new Set<string>()
  for (const raw of opts.dateDates ?? []) {
    const date = typeof raw === 'string' ? raw.trim() : ''
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || seenDateDates.has(date)) continue
    const parsed = new Date(`${date}T00:00:00Z`)
    if (Number.isNaN(parsed.getTime())) continue
    seenDateDates.add(date)
    entries.push({
      url: `${base}/date/${date}`,
      lastModified: parsed,
      changeFrequency: 'daily',
      priority: 0.6,
    })
  }

  entries.push({
    url: `${base}/embed/docs`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.7,
  })

  const listedStories = Math.min(opts.stories.length, max)
  const allStoriesPages = allStoriesPageCount(listedStories, ALL_STORIES_PER_PAGE)
  for (let page = 1; page <= allStoriesPages; page++) {
    entries.push({
      url: page === 1 ? `${base}/all-stories` : `${base}/all-stories/${page}`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: page === 1 ? 0.8 : 0.5,
    })
  }

  const seenOutlets = new Set<string>()
  for (const outlet of opts.outlets ?? []) {
    const slug = typeof outlet?.slug === 'string' ? outlet.slug.trim() : ''
    if (!slug || seenOutlets.has(slug)) continue
    seenOutlets.add(slug)
    entries.push({
      url: `${base}/outlet/${encodeURIComponent(slug)}`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.6,
    })
  }

  for (const cat of opts.categories) {
    entries.push({
      url: `${base}/?category=${encodeURIComponent(cat)}`,
      lastModified: now,
      changeFrequency: 'hourly',
      priority: 0.9,
    })
  }

  const seen = new Set<string>()
  let added = 0
  for (const story of opts.stories) {
    if (added >= max) break
    if (!story?.id || seen.has(story.id)) continue
    seen.add(story.id)
    const entry: SitemapEntry = {
      url: `${base}/story/${encodeURIComponent(story.id)}`,
      changeFrequency: 'weekly',
      priority: 0.7,
    }
    if (story.lastmod && Number.isFinite(story.lastmod)) {
      entry.lastModified = new Date(story.lastmod)
    }
    entries.push(entry)
    added += 1
  }

  return entries
}
