/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import {
  NEWS_SITEMAP_FALLBACK_COUNT,
  NEWS_SITEMAP_MAX_URLS,
  NEWS_SITEMAP_WINDOW_MS,
  buildNewsSitemapXml,
  buildSitemapIndexXml,
  selectNewsSitemapStories,
  type NewsSitemapStory,
} from '../src/lib/news-sitemap'

const NOW = Date.UTC(2026, 11, 29, 12, 0, 0)
const HOUR = 60 * 60 * 1000
const W3C_DATE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/

function parsesAsXml(xml: string): boolean {
  const result = spawnSync(
    'python3',
    [
      '-c',
      'import sys, xml.etree.ElementTree as ET\nET.fromstring(sys.stdin.read())',
    ],
    { input: xml, encoding: 'utf8' },
  )
  return !result.error && result.status === 0
}

function urlBlocks(xml: string): string[] {
  return [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => m[1])
}

function tagValue(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))
  return m ? m[1].trim() : ''
}

function freshStory(i: number, hoursAgo = i * 0.1): NewsSitemapStory {
  return {
    id: `fresh${i}`,
    title: `Fresh story ${i} & update`,
    latestSeen: NOW - hoursAgo * HOUR,
    outlets: ['BBC News', 'Reuters', 'BBC News'],
  }
}

describe('Google News sitemap builder', () => {
  test('parses as XML and includes every required news field plus outlets keywords', () => {
    const stories: NewsSitemapStory[] = [
      ...Array.from({ length: 5 }, (_, i) => freshStory(i + 1)),
      {
        id: 'stale',
        title: 'Old story outside the window',
        latestSeen: NOW - 72 * HOUR,
        outlets: ['Old Outlet'],
      },
    ]
    const built = buildNewsSitemapXml(stories, NOW)

    expect(parsesAsXml(built.xml)).toBe(true)
    expect(built.xml).toContain(
      'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
    )
    expect(built.xml).toContain(
      'xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"',
    )
    expect(built.xml).toContain('<?xml version="1.0" encoding="UTF-8"?>')
    expect(built.urlCount).toBe(5)
    expect(built.usedFallback).toBe(false)

    const blocks = urlBlocks(built.xml)
    expect(blocks.length).toBe(5)
    for (const block of blocks) {
      const loc = tagValue(block, 'loc')
      expect(loc).toMatch(/^https:\/\/neutralwire\.org\/story\/[A-Za-z0-9_-]+$/)
      expect(block).toContain('<news:news>')
      expect(block).toContain('<news:publication>')
      expect(tagValue(block, 'news:name')).toBe('NeutralWire')
      expect(tagValue(block, 'news:language')).toBe('en')
      const date = tagValue(block, 'news:publication_date')
      expect(date).toMatch(W3C_DATE)
      expect(Number.isFinite(Date.parse(date))).toBe(true)
      expect(tagValue(block, 'news:title').length).toBeGreaterThan(0)
      expect(tagValue(block, 'news:keywords')).toBe('BBC News, Reuters')
    }
    expect(built.xml).not.toContain('Old story outside the window')
    expect(built.xml).not.toContain('<loc>https://neutralwire.org/stats</loc>')
    expect(built.xml).not.toContain('<loc>https://neutralwire.org/extension</loc>')
  })

  test('escapes XML in titles and keywords and writes a valid W3C date', () => {
    const built = buildNewsSitemapXml(
      [
        ...Array.from({ length: 5 }, (_, i) => freshStory(i + 1)),
        {
          id: 'special',
          title: 'A & B <script>alert("x")</script>',
          latestSeen: NOW - HOUR,
          outlets: ['A & B News', "O'Reilly Media"],
        },
      ],
      NOW,
    )
    expect(parsesAsXml(built.xml)).toBe(true)
    const special = urlBlocks(built.xml).find((b) =>
      b.includes('<loc>https://neutralwire.org/story/special</loc>'),
    )
    expect(special).toBeDefined()
    expect(tagValue(special!, 'news:title')).toBe(
      'A &amp; B &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;',
    )
    expect(tagValue(special!, 'news:keywords')).toBe(
      'A &amp; B News, O&apos;Reilly Media',
    )
    expect(tagValue(special!, 'news:publication_date')).toBe(
      '2026-12-29T11:00:00Z',
    )
  })

  test('keeps only stories inside the 48 hour window and caps at 1,000 URLs', () => {
    const stories: NewsSitemapStory[] = Array.from(
      { length: NEWS_SITEMAP_MAX_URLS + 50 },
      (_, i) => ({
        id: `story${i}`,
        title: `Story ${i}`,
        latestSeen: NOW - i * 1000,
        outlets: ['Outlet'],
      }),
    )
    stories.push({
      id: 'too-old',
      title: 'Too old',
      latestSeen: NOW - NEWS_SITEMAP_WINDOW_MS - 1,
      outlets: ['Outlet'],
    })
    const built = buildNewsSitemapXml(stories, NOW)

    expect(parsesAsXml(built.xml)).toBe(true)
    expect(built.urlCount).toBe(NEWS_SITEMAP_MAX_URLS)
    expect(urlBlocks(built.xml).length).toBe(NEWS_SITEMAP_MAX_URLS)
    expect(built.xml).not.toContain('/story/too-old')
    expect(built.newest).toBe(NOW)
    expect(built.oldest).not.toBeNull()
    expect(NOW - built.oldest!).toBeLessThanOrEqual(NEWS_SITEMAP_WINDOW_MS)
    for (const block of urlBlocks(built.xml)) {
      const date = Date.parse(tagValue(block, 'news:publication_date'))
      expect(NOW - date).toBeGreaterThanOrEqual(0)
      expect(NOW - date).toBeLessThanOrEqual(NEWS_SITEMAP_WINDOW_MS)
    }
  })

  test('falls back to the newest 20 stories when fewer than 5 are fresh', () => {
    const stories: NewsSitemapStory[] = [
      ...Array.from({ length: 4 }, (_, i) => freshStory(i + 1)),
      ...Array.from({ length: 25 }, (_, i) => ({
        id: `old${i}`,
        title: `Old story ${i}`,
        latestSeen: NOW - (72 + i) * HOUR,
        outlets: ['Old Outlet'],
      })),
    ]
    const selected = selectNewsSitemapStories(stories, NOW)
    expect(selected.freshCount).toBe(4)
    expect(selected.usedFallback).toBe(true)
    expect(selected.stories.length).toBe(NEWS_SITEMAP_FALLBACK_COUNT)
    expect(selected.stories.length).toBe(20)
    expect(selected.stories[0].id).toBe('fresh1')
    expect(selected.stories[4].id).toBe('old0')
    expect(selected.stories[19].id).toBe('old15')

    const built = buildNewsSitemapXml(stories, NOW)
    expect(parsesAsXml(built.xml)).toBe(true)
    expect(built.usedFallback).toBe(true)
    expect(built.urlCount).toBe(20)
  })

  test('does not fall back at exactly 5 fresh stories', () => {
    const stories: NewsSitemapStory[] = [
      ...Array.from({ length: 5 }, (_, i) => freshStory(i + 1)),
      ...Array.from({ length: 20 }, (_, i) => ({
        id: `old${i}`,
        title: `Old story ${i}`,
        latestSeen: NOW - 72 * HOUR,
      })),
    ]
    const selected = selectNewsSitemapStories(stories, NOW)
    expect(selected.freshCount).toBe(5)
    expect(selected.usedFallback).toBe(false)
    expect(selected.stories.map((s) => s.id)).toEqual([
      'fresh1',
      'fresh2',
      'fresh3',
      'fresh4',
      'fresh5',
    ])
  })
})

describe('sitemap index builder', () => {
  test('parses as XML and lists /sitemap.xml and /news-sitemap.xml with lastmod', () => {
    const xml = buildSitemapIndexXml(
      [
        { loc: '/sitemap.xml', lastmod: NOW },
        { loc: '/news-sitemap.xml', lastmod: NOW - HOUR },
      ],
      'https://neutralwire.org',
    )
    expect(parsesAsXml(xml)).toBe(true)
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>')
    expect(xml).toContain(
      '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    )
    const blocks = [...xml.matchAll(/<sitemap>([\s\S]*?)<\/sitemap>/g)].map(
      (m) => m[1],
    )
    expect(blocks.length).toBe(2)
    expect(blocks.map((b) => tagValue(b, 'loc'))).toEqual([
      'https://neutralwire.org/sitemap.xml',
      'https://neutralwire.org/news-sitemap.xml',
    ])
    for (const block of blocks) {
      const lastmod = tagValue(block, 'lastmod')
      expect(lastmod).toMatch(W3C_DATE)
      expect(Number.isFinite(Date.parse(lastmod))).toBe(true)
    }
    expect(xml).not.toContain('/stats')
    expect(xml).not.toContain('/extension')
  })

  test('news sitemap never emits /stats or /extension URLs', () => {
    const built = buildNewsSitemapXml(
      [
        ...Array.from({ length: 5 }, (_, i) => freshStory(i + 1)),
        {
          id: 'extension',
          title: 'Extension story',
          latestSeen: NOW - HOUR,
          outlets: ['Outlet'],
        },
      ],
      NOW,
    )
    expect(built.xml).not.toContain('https://neutralwire.org/extension')
    expect(built.xml).not.toContain('https://neutralwire.org/stats')
    expect(built.xml).toContain(
      '<loc>https://neutralwire.org/story/extension</loc>',
    )
  })
})
