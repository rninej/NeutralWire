/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import {
  buildFeedCatalog,
  renderFeedXml,
  validateRssXml,
} from '../src/lib/feeds-core.mjs'
import { buildSitemapEntries } from '../src/lib/sitemap-entries'
import { isStaticContentPage } from '../scripts/static-page-transform.mjs'

const OUTLETS = [
  { id: 'bbc', name: 'BBC News', rating: 'center' },
  { id: 'guardian', name: 'The Guardian', rating: 'left' },
  { id: 'mail', name: 'Daily Mail', rating: 'right' },
]

const STORIES = Array.from({ length: 35 }, (_, i) => ({
  id: `s${i}`,
  title: `Story ${i} & more <news>`,
  latestSeen: 1_000_000 - i * 1000,
  outletCount: 3,
  outlets: [
    { id: 'bbc', name: 'BBC News', rating: 'center' },
    { id: 'guardian', name: 'The Guardian', rating: 'left' },
    { id: 'mail', name: 'Daily Mail', rating: 'right' },
  ],
}))

const OPEN_DATA = {
  outlets: OUTLETS,
  stories: STORIES,
  generatedAt: '2026-12-29T00:00:00.000Z',
}

function fixtureCatalog() {
  const outletStories = {
    outlets: {
      bbc: {
        id: 'bbc',
        name: 'BBC News',
        stories: STORIES.map((story) => ({
          id: story.id,
          title: story.title,
          latestSeen: story.latestSeen,
        })),
      },
      guardian: {
        id: 'guardian',
        name: 'The Guardian',
        stories: STORIES.map((story) => ({
          id: story.id,
          title: story.title,
          latestSeen: story.latestSeen,
        })),
      },
      mail: {
        id: 'mail',
        name: 'Daily Mail',
        stories: STORIES.map((story) => ({
          id: story.id,
          title: story.title,
          latestSeen: story.latestSeen,
        })),
      },
    },
  }
  const dateArchive = {
    days: [
      {
        date: '2026-12-29',
        humanDate: '29 December 2026',
        storyCount: 2,
        stories: STORIES.slice(0, 2),
      },
    ],
  }
  return buildFeedCatalog(OPEN_DATA, {
    outletStories,
    dateArchive,
    compareIds: STORIES.map((story) => story.id),
    updatedAt: '2026-12-29T00:00:00.000Z',
  })
}

describe('feed catalog', () => {
  test('builds one feed per outlet, chosen pair and day', () => {
    const catalog = fixtureCatalog()
    expect(catalog.outlets.map((feed) => feed.slug)).toEqual([
      'bbc-news',
      'the-guardian',
      'daily-mail',
    ])
    expect(catalog.pairs).toHaveLength(3)
    expect(catalog.dates.map((feed) => feed.date)).toEqual(['2026-12-29'])
    expect(catalog.outlets[0].count).toBe(30)
    expect(catalog.pairs[0].count).toBe(30)
    expect(catalog.dates[0].count).toBe(2)
  })

  test('outlet and pair feeds cap at the newest 30 stories', () => {
    const catalog = fixtureCatalog()
    expect(catalog.outlets[0].items).toHaveLength(30)
    expect(catalog.pairs[0].items).toHaveLength(30)
    expect(catalog.outlets[0].items[0].id).toBe('s0')
    expect(catalog.outlets[0].items[29].id).toBe('s29')
  })

  test('renders valid RSS 2.0 with escaped titles and required item fields', () => {
    const catalog = fixtureCatalog()
    const feed = catalog.outlets[0]
    const xml = renderFeedXml(feed)
    const checked = validateRssXml(xml)
    expect(checked).toEqual({ ok: true, error: '', itemCount: 30 })
    expect(xml).toContain('<rss version="2.0"')
    expect(xml).toContain('<link>https://neutralwire.org/outlet/bbc-news</link>')
    expect(xml).toContain('<title>Story 0 &amp; more &lt;news&gt;</title>')
    expect(xml).toContain('<pubDate>')
    expect(xml).toContain('<description>')
    expect(xml).toContain('application/rss+xml')
  })

  test('validator rejects broken, empty and mismatched XML', () => {
    const catalog = fixtureCatalog()
    const xml = renderFeedXml(catalog.outlets[0])
    expect(validateRssXml('').ok).toBe(false)
    expect(validateRssXml('<rss><channel></channel></rss>').ok).toBe(false)
    expect(validateRssXml(xml.replace('</rss>', '')).ok).toBe(false)
    expect(validateRssXml(xml.replace('<title>', '<title>Raw & title')).ok).toBe(false)
  })
})

describe('feed discovery wiring', () => {
  test('sitemap includes /feeds and no feed XML URLs', () => {
    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: [],
      stories: [],
      dateDates: ['2026-12-29'],
      comparePairs: ['bbc-news-vs-fox-news'],
      outlets: [{ slug: 'bbc-news' }],
    })
    const urls = entries.map((entry) => entry.url)
    expect(urls).toContain('https://neutralwire.org/feeds')
    expect(urls.some((url) => url.includes('/feed/') && url.endsWith('.xml'))).toBe(false)
  })

  test('feeds index is stripped of the Next client runtime', () => {
    expect(isStaticContentPage('feeds/index.html')).toBe(true)
  })
})

const BUILT_FEEDS = path.join(process.cwd(), 'out', 'feed')
if (fs.existsSync(BUILT_FEEDS)) {
  test('built sample feeds are valid XML and the feeds index stays small', () => {
    const samples = [
      path.join(BUILT_FEEDS, 'outlet', 'bbc-news.xml'),
      path.join(BUILT_FEEDS, 'compare', 'bbc-news-vs-daily-mail.xml'),
      path.join(BUILT_FEEDS, 'date', '2026-12-29.xml'),
    ]
    for (const file of samples) {
      if (!fs.existsSync(file)) continue
      const checked = validateRssXml(fs.readFileSync(file, 'utf8'))
      expect(checked.ok).toBe(true)
      expect(checked.itemCount).toBeGreaterThan(0)
    }
    const index = path.join(process.cwd(), 'out', 'feeds', 'index.html')
    if (fs.existsSync(index)) {
      expect(fs.statSync(index).size).toBeLessThan(400 * 1024)
      const html = fs.readFileSync(index, 'utf8')
      expect(html).not.toContain('self.__next_f')
      expect(html).toContain('data-feed-copy-url=')
      expect(html).toContain('/feed/outlet/bbc-news.xml')
    }
  })
}
