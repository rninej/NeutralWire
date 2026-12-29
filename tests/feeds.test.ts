/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import {
  buildFeedCatalog,
  renderFeedXml,
  renderOpml,
  validateOpmlCatalog,
  validateOpmlXml,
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

function opmlFixtureCatalog() {
  const base = fixtureCatalog()
  return {
    ...base,
    weeks: [
      {
        key: '2026-W53',
        humanRange: '28 Dec 2026 – 3 Jan 2027',
        title: 'NeutralWire — Week 2026-W53 coverage',
        description: 'Weekly coverage.',
        feedPath: '/feed/week/2026-W53.xml',
        pagePath: '/week/2026-W53',
        count: 2,
        items: [],
      },
    ],
    countries: [
      {
        slug: 'uk',
        name: 'United Kingdom',
        title: 'NeutralWire — United Kingdom coverage',
        description: 'UK coverage.',
        feedPath: '/feed/country/uk.xml',
        pagePath: '/country/uk',
        count: 2,
        items: [],
      },
    ],
  }
}

describe('OPML catalogue', () => {
  test('renders OPML 2.0 with all groups and exactly the catalogue feeds', () => {
    const catalog = opmlFixtureCatalog()
    const xml = renderOpml(catalog)
    const checked = validateOpmlXml(xml)
    expect(checked.ok).toBe(true)
    expect(checked.feedCount).toBe(9)
    expect(xml).toContain('<opml version="2.0">')
    const groupOrder = ['Outlets', 'Compare', 'Days', 'Weekly', 'Countries'].map((name) =>
      xml.indexOf(`text="${name}"`),
    )
    expect(groupOrder.every((index) => index >= 0)).toBe(true)
    expect([...groupOrder].sort((a, b) => a - b)).toEqual(groupOrder)
    for (const feed of [
      ...catalog.outlets,
      ...catalog.pairs,
      ...catalog.dates,
      ...catalog.weeks,
      ...catalog.countries,
    ]) {
      expect(xml).toContain(`xmlUrl="https://neutralwire.org${feed.feedPath}"`)
      expect(xml).toContain(`htmlUrl="https://neutralwire.org${feed.pagePath}"`)
      expect(xml).toContain(`title="${feed.title.replace(/&/g, '&amp;')}"`)
    }
    expect(validateOpmlCatalog(xml, catalog)).toEqual({ ok: true, error: '', feedCount: 9 })
  })

  test('fails when a catalogue feed is missing from the OPML', () => {
    const catalog = opmlFixtureCatalog()
    const xml = renderOpml(catalog).replace(/^.*bbc-news\.xml.*\n/m, '')
    const checked = validateOpmlCatalog(xml, catalog)
    expect(checked.ok).toBe(false)
    expect(checked.error).toContain('missing 1 catalogue feed')
  })

  test('fails when an OPML xmlUrl is not in the catalogue', () => {
    const catalog = opmlFixtureCatalog()
    const extra =
      '      <outline type="rss" text="Extra" title="Extra" xmlUrl="https://neutralwire.org/feed/outlet/extra.xml" htmlUrl="https://neutralwire.org/outlet/extra"/>\n'
    const xml = renderOpml(catalog).replace('  </body>', `${extra}  </body>`)
    const checked = validateOpmlCatalog(xml, catalog)
    expect(checked.ok).toBe(false)
    expect(checked.error).toContain('not in the catalogue')
  })

  test('fails when the OPML is not well-formed XML', () => {
    const catalog = opmlFixtureCatalog()
    const missingClose = renderOpml(catalog).replace('</opml>', '')
    expect(validateOpmlXml(missingClose).ok).toBe(false)
    expect(validateOpmlCatalog(missingClose, catalog).ok).toBe(false)
    const rawAmp = renderOpml(catalog).replace('NeutralWire RSS feeds', 'NeutralWire & RSS feeds')
    expect(validateOpmlXml(rawAmp).ok).toBe(false)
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
    expect(urls).toContain('https://neutralwire.org/feeds/neutralwire.opml')
    expect(urls.some((url) => url.includes('/feed/') && url.endsWith('.xml'))).toBe(false)
  })

  test('IndexNow refresh script includes the OPML download', () => {
    const source = fs.readFileSync('scripts/indexnow-refresh.mjs', 'utf8')
    expect(source).toContain("path.join(ROOT, 'out', 'feeds', 'neutralwire.opml')")
    expect(source).toContain('${ORIGIN}/feeds/neutralwire.opml')
  })

  test('OPML route sets a download content type and disposition', () => {
    const source = fs.readFileSync('src/app/feeds/[file]/route.ts', 'utf8')
    expect(source).toContain("file: 'neutralwire.opml'")
    expect(source).toContain('text/x-opml; charset=utf-8')
    expect(source).toContain('Content-Disposition')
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
    const opml = path.join(process.cwd(), 'out', 'feeds', 'neutralwire.opml')
    const catalogFile = path.join(process.cwd(), 'public', 'data', 'feeds.json')
    if (fs.existsSync(opml) && fs.existsSync(catalogFile)) {
      const catalog = JSON.parse(fs.readFileSync(catalogFile, 'utf8'))
      const checked = validateOpmlCatalog(fs.readFileSync(opml, 'utf8'), catalog)
      const total =
        catalog.outlets.length +
        catalog.pairs.length +
        catalog.dates.length +
        catalog.weeks.length +
        catalog.countries.length
      expect(checked).toEqual({ ok: true, error: '', feedCount: total })
      expect(fs.statSync(opml).size).toBeLessThan(200 * 1024)
      if (fs.existsSync(index)) {
        const html = fs.readFileSync(index, 'utf8')
        expect(html).toContain('data-feed-downloads')
        expect(html).toContain('href="/feeds/neutralwire.opml"')
        expect(html).toContain('href="/data/feeds.json"')
      }
    }
  })
}
