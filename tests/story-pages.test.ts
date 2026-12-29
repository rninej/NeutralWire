/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import {
  HOME_LATEST_STORY_LINKS,
  STORY_PAGE_LIMIT,
  selectNewestStoryPages,
} from '../src/lib/story-pages'
import {
  SITEMAP_STORY_LIMIT,
  buildSitemapEntries,
} from '../src/lib/sitemap-entries'
import {
  buildNewsArticleJsonLd,
  buildStoryMetadata,
  storyCanonicalUrl,
} from '../src/lib/story-seo'

function makeStories(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `story-${i}`,
    title: `Story number ${i}`,
    latestSeen: Date.UTC(2026, 11, 1) + i * 1000,
  }))
}

describe('static story page selection', () => {
  test('story page limit covers more than 1000 and home keeps the top 20 links', () => {
    expect(STORY_PAGE_LIMIT).toBeGreaterThan(1000)
    expect(SITEMAP_STORY_LIMIT).toBeGreaterThan(1000)
    expect(HOME_LATEST_STORY_LINKS).toBe(20)
  })

  test('selects every story newest first by latestSeen without the old 1000 cap', () => {
    const all = makeStories(1500)
    const picked = selectNewestStoryPages(all, STORY_PAGE_LIMIT)
    expect(picked.length).toBe(1500)
    expect(picked[0].id).toBe('story-1499')
    expect(picked[999].id).toBe('story-500')
    expect(picked[1000].id).toBe('story-499')
    expect(picked[1499].id).toBe('story-0')
  })

  test('sitemap contains every story URL, a deep sample and no stats or extension', () => {
    const picked = selectNewestStoryPages(makeStories(1500), STORY_PAGE_LIMIT)
    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: ['top'],
      stories: picked.map((s) => ({ id: s.id, lastmod: s.latestSeen ?? undefined })),
      maxStories: SITEMAP_STORY_LIMIT,
    })
    const urls = entries.map((e) => e.url)
    const storyEntries = entries.filter((e) => e.url.includes('/story/'))
    expect(storyEntries.length).toBe(1500)
    expect(urls).toContain('https://neutralwire.org/story/story-700')
    expect(urls).toContain('https://neutralwire.org/story/story-0')
    expect(urls).toContain('https://neutralwire.org/story/story-1499')
    const sample = storyEntries.find((e) => e.url.endsWith('/story/story-700'))
    expect(sample?.lastModified?.getTime()).toBe(
      Date.UTC(2026, 11, 1) + 700 * 1000,
    )
    expect(urls).not.toContain('https://neutralwire.org/stats')
    expect(urls).not.toContain('https://neutralwire.org/extension')
  })
})

describe('sampled deep story page SEO', () => {
  const topic = {
    topicId: 'story-700',
    title: 'A sampled deep story from the new range',
    summary: 'A useful neutral summary.',
    firstSeen: Date.UTC(2026, 11, 20, 10, 0, 0),
    latestSeen: Date.UTC(2026, 11, 21, 12, 30, 0),
    imageUrl: null,
    articles: [
      { sourceId: 'bbc', sourceName: 'BBC News', leaning: 'center', link: 'https://www.bbc.com/news/x' },
      { sourceId: 'cnn', sourceName: 'CNN', leaning: 'left', link: 'https://www.cnn.com/x' },
    ],
  }

  test('still has NewsArticle JSON-LD and canonical tag metadata', () => {
    const meta = buildStoryMetadata('story-700', topic as never, null)
    expect(meta.alternates?.canonical).toBe(storyCanonicalUrl('story-700'))
    expect(meta.alternates?.canonical).toBe('https://neutralwire.org/story/story-700')
    const ld = JSON.parse(buildNewsArticleJsonLd('story-700', topic as never, null))
    expect(ld['@type']).toBe('NewsArticle')
    expect(ld.headline).toBe('A sampled deep story from the new range')
    expect(ld.url).toBe('https://neutralwire.org/story/story-700')
    expect(ld.publisher.name).toBe('NeutralWire')
  })
})

const OUT = path.join(process.cwd(), 'out')
const STORY_DIR = path.join(OUT, 'story')
const MANIFEST_FILE = path.join(process.cwd(), 'public', 'data', 'manifest.json')
const PAGES_FILE = path.join(process.cwd(), 'public', 'data', 'story-pages.json')
const COMPARES_FILE = path.join(process.cwd(), 'public', 'data', 'story-compares.json')

if (
  fs.existsSync(STORY_DIR) &&
  fs.existsSync(MANIFEST_FILE) &&
  fs.existsSync(PAGES_FILE) &&
  fs.existsSync(COMPARES_FILE)
) {
  describe('built story pages cover the whole snapshot', () => {
    const manifestIds = (
      JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8')) as { storyIds?: string[] }
    ).storyIds ?? []
    const pageIds = (
      JSON.parse(fs.readFileSync(PAGES_FILE, 'utf8')) as { storyIds?: string[] }
    ).storyIds ?? []
    const compares = (
      JSON.parse(fs.readFileSync(COMPARES_FILE, 'utf8')) as { stories?: Record<string, unknown> }
    ).stories ?? {}
    const builtDirs = new Set(
      fs
        .readdirSync(STORY_DIR, { withFileTypes: true })
        .filter(
          (entry) =>
            entry.isDirectory() && fs.existsSync(path.join(STORY_DIR, entry.name, 'index.html')),
        )
        .map((entry) => entry.name),
    )

    test('every snapshot story has a page and the page count matches the snapshot', () => {
      expect(manifestIds.length).toBeGreaterThan(1000)
      expect(pageIds.length).toBe(manifestIds.length)
      expect(builtDirs.size).toBe(manifestIds.length)
      for (const id of manifestIds) {
        expect(builtDirs.has(id)).toBe(true)
      }
      const sitemap = fs.readFileSync(path.join(OUT, 'sitemap.xml'), 'utf8')
      const sitemapStoryUrls = [
        ...sitemap.matchAll(/<loc>https:\/\/neutralwire\.org\/story\/([^<]+)<\/loc>/g),
      ].map((match) => match[1])
      expect(sitemapStoryUrls.length).toBe(manifestIds.length)
      expect(new Set(sitemapStoryUrls)).toEqual(new Set(manifestIds))
      expect([...sitemap.matchAll(/<loc>/g)].length).toBeLessThan(50_000)
    })

    test('a new page beyond the old 1000 has share links, related, compare, canonical, JSON-LD and footer', () => {
      const extraWithCompare =
        pageIds.slice(1000).find((id) => Array.isArray((compares as Record<string, unknown>)[id])) ??
        pageIds.at(-1)!
      const html = fs.readFileSync(path.join(STORY_DIR, extraWithCompare, 'index.html'), 'utf8')
      expect(html).toContain(`rel="canonical" href="https://neutralwire.org/story/${extraWithCompare}/"`)
      expect(html).toContain('"@type":"NewsArticle"')
      expect(html).toContain('x.com/intent/post?url=')
      expect(html).toContain(`data-nw-copy-url="https://neutralwire.org/story/${extraWithCompare}"`)
      expect(html).toContain('Related stories')
      expect(html).toContain('How other outlets covered this')
      expect(html).toContain('data-story-compares')
      expect(html).toContain('Open data')
      expect(html).toContain('Daily reports')
      expect(html).toContain('href="/compare"')
      expect(html).not.toContain('self.__next_f')
    })
  })
}
