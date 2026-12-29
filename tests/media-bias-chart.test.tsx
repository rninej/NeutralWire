/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import MediaBiasChartPage, {
  MediaBiasChartView,
  metadata,
} from '../src/app/media-bias-chart/page'
import OutletsPage from '../src/app/outlets/page'
import {
  buildMediaBiasChart,
  chartOutlets,
  filterStoriesToIds,
  formatSnapshotDate,
} from '../src/lib/media-bias-chart'
import { buildOutletPageData } from '../src/lib/outlet-pages'
import { NEWS_SOURCES } from '../src/lib/news-sources'
import { buildSitemapEntries } from '../src/lib/sitemap-entries'
import { readStaticJson, readStoryIndex } from '../src/lib/static-data'
import { selectNewestStoryPages, STORY_PAGE_LIMIT } from '../src/lib/story-pages'
import type { OpenDataSource } from '../src/lib/open-data-schema'

const SAMPLE_OUTLETS = [
  { id: 'theguardian', name: 'The Guardian', rating: 'left' },
  { id: 'bbc', name: 'BBC News', rating: 'center' },
  { id: 'dailymail', name: 'Daily Mail', rating: 'right' },
]

const SAMPLE_STORIES = [
  { id: 's1', title: 'Shared story', outlets: [{ id: 'theguardian', name: 'The Guardian' }, { id: 'bbc', name: 'BBC News' }] },
  { id: 's2', title: 'Guardian story', outlets: [{ id: 'theguardian', name: 'The Guardian' }] },
  { id: 's3', title: 'BBC story', outlets: [{ id: 'bbc', name: 'BBC News' }] },
  { id: 's4', title: 'Daily Mail story', outlets: [{ id: 'dailymail', name: 'Daily Mail' }] },
]

const OUT = path.join(process.cwd(), 'out')
const BUILT_CHART = path.join(OUT, 'media-bias-chart', 'index.html')

describe('media bias chart data', () => {
  test('formats the snapshot date from the manifest timestamp', () => {
    expect(formatSnapshotDate('2026-12-29T04:33:42.004Z')).toBe('29 December 2026')
    expect(formatSnapshotDate(undefined)).toBe('date not in this snapshot')
    expect(formatSnapshotDate('not a date')).toBe('date not in this snapshot')
  })

  test('groups outlets left, centre and right and counts stories once per outlet', () => {
    const chart = buildMediaBiasChart({
      outlets: SAMPLE_OUTLETS,
      stories: SAMPLE_STORIES,
      snapshotUpdatedAt: '2026-12-29T04:33:42.004Z',
    })
    expect(chart.snapshotDate).toBe('29 December 2026')
    expect(chart.directory.totalOutlets).toBe(3)
    expect(chart.directory.split).toEqual({ left: 1, center: 1, right: 1 })
    expect(chart.directory.sections.map((s) => s.label)).toEqual(['Left', 'Centre', 'Right'])
    expect(chartOutlets(chart).map((o) => [o.name, o.storyCount])).toEqual([
      ['The Guardian', 2],
      ['BBC News', 2],
      ['Daily Mail', 1],
    ])
  })

  test('counts match the outlet pages for every outlet', () => {
    const chart = buildMediaBiasChart({
      outlets: SAMPLE_OUTLETS,
      stories: SAMPLE_STORIES,
    })
    for (const outlet of chartOutlets(chart)) {
      const page = buildOutletPageData(SAMPLE_OUTLETS, SAMPLE_STORIES, outlet.slug)
      expect(page).not.toBeNull()
      expect(page?.storyCount).toBe(outlet.storyCount)
    }
  })

  test('filters stories to the built story pages and keeps all 96 outlets', () => {
    const ids = new Set(SAMPLE_STORIES.map((s) => s.id))
    expect(filterStoriesToIds(SAMPLE_STORIES, ids)?.length).toBe(4)
    expect(filterStoriesToIds(SAMPLE_STORIES, new Set(['s1']))?.length).toBe(1)
    expect(filterStoriesToIds(undefined, ids)).toBeUndefined()

    const fallback = buildMediaBiasChart({
      outlets: NEWS_SOURCES,
      stories: undefined,
    })
    expect(fallback.directory.totalOutlets).toBe(96)
    for (const outlet of chartOutlets(fallback)) {
      expect(outlet.storyCount).toBeNull()
      expect(outlet.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    }
  })
})

describe('/media-bias-chart page', () => {
  const chart = buildMediaBiasChart({
    outlets: SAMPLE_OUTLETS,
    stories: SAMPLE_STORIES,
    snapshotUpdatedAt: '2026-12-29T04:33:42.004Z',
  })
  const html = renderToStaticMarkup(<MediaBiasChartView chart={chart} />)

  test('has search metadata, canonical and Open Graph tags', () => {
    expect(String(metadata.title)).toContain('Media bias chart')
    expect(String(metadata.description)).toContain('96 news outlets')
    expect(metadata.alternates?.canonical).toBe('/media-bias-chart')
    expect(metadata.openGraph).toBeDefined()
    const og = metadata.openGraph as Record<string, unknown>
    expect(String(og.title)).toContain('Media bias chart')
    expect(og.url).toBe('/media-bias-chart')
  })

  test('renders a plain HTML chart with outlet names, counts and outlet links', () => {
    expect(html).not.toContain('<script')
    expect(html).toContain('data-chart-section="left"')
    expect(html).toContain('data-chart-section="center"')
    expect(html).toContain('data-chart-section="right"')
    expect(html).toContain('href="/outlet/the-guardian"')
    expect(html).toContain('href="/outlet/bbc-news"')
    expect(html).toContain('href="/outlet/daily-mail"')
    expect(html).toContain('2 stories')
    expect(html).toContain('1 story')
    expect(html).toContain('data-outlet-row')
    expect(html).toContain('data-outlet-count="2"')
  })

  test('has the method note with sources, limits and snapshot date', () => {
    expect(html).toContain('data-method-note')
    expect(html).toContain('src/lib/news-sources.ts')
    expect(html).toContain('AllSides')
    expect(html).toContain('Media Bias/Fact Check')
    expect(html).toContain('rough grouping')
    expect(html).toContain('not a rating of quality, accuracy or truth')
    expect(html).toContain('not every outlet that exists')
    expect(html).toContain('29 December 2026')
    expect(html).toContain('data-snapshot-date')
  })

  test('links to the home page, /outlets and /free-ground-news-alternative', () => {
    expect(html).toContain('href="/"')
    expect(html).toContain('href="/outlets"')
    expect(html).toContain('href="/free-ground-news-alternative"')
  })

  test('/outlets page links to the chart', () => {
    const outletsHtml = renderToStaticMarkup(<OutletsPage />)
    expect(outletsHtml).toMatch(/href="\/media-bias-chart\/?"/)
  })

  test('is listed in the sitemap', () => {
    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: [],
      stories: [],
    })
    const entry = entries.find((e) => e.url === 'https://neutralwire.org/media-bias-chart')
    expect(entry).toBeDefined()
    expect(entry?.priority).toBe(0.8)
  })

  test('default page renders 96 outlets when the snapshot is missing', () => {
    const pageHtml = renderToStaticMarkup(<MediaBiasChartPage />)
    const rows = pageHtml.match(/data-outlet-row/g) || []
    expect(rows.length).toBe(96)
    expect(pageHtml).toContain('data-method-note')
  })
})

if (fs.existsSync(BUILT_CHART)) {
  describe('built media bias chart', () => {
    const html = fs.readFileSync(BUILT_CHART, 'utf8')
    const rowRegex = /<li[^>]*data-outlet-row[^>]*>/g
    const rows = [...html.matchAll(rowRegex)].map((match) => {
      const tag = match[0]
      const slug = (tag.match(/data-outlet-slug="([^"]+)"/) || [])[1] || ''
      const count = (tag.match(/data-outlet-count="([^"]+)"/) || [])[1] || ''
      return { slug, count }
    })

    test('renders all 96 outlets with a real built outlet page each', () => {
      expect(rows.length).toBe(96)
      expect(new Set(rows.map((row) => row.slug)).size).toBe(96)
      for (const row of rows) {
        expect(row.slug.length).toBeGreaterThan(0)
        expect(fs.existsSync(path.join(OUT, 'outlet', row.slug, 'index.html'))).toBe(true)
      }
    })

    test('counts match the built outlet pages and the real snapshot', () => {
      const openData = readStaticJson<
        OpenDataSource & { snapshotUpdatedAt?: string }
      >('open-data.json')
      expect(openData).not.toBeNull()
      const builtIds = new Set(
        selectNewestStoryPages(readStoryIndex(), STORY_PAGE_LIMIT).map((s) => s.id),
      )
      const stories = Array.isArray(openData?.stories)
        ? filterStoriesToIds(openData?.stories, builtIds)
        : undefined
      const chart = buildMediaBiasChart({
        outlets: openData?.outlets,
        stories,
        snapshotUpdatedAt: openData?.snapshotUpdatedAt,
      })
      expect(chart.directory.totalOutlets).toBe(96)
      for (const outlet of chartOutlets(chart)) {
        const page = buildOutletPageData(openData?.outlets, stories, outlet.slug)
        expect(page).not.toBeNull()
        expect(page?.storyCount).toBe(outlet.storyCount)
        const row = rows.find((r) => r.slug === outlet.slug)
        expect(row).toBeDefined()
        expect(row?.count).toBe(String(outlet.storyCount))
        const outletHtml = fs.readFileSync(
          path.join(OUT, 'outlet', outlet.slug, 'index.html'),
          'utf8',
        )
        const match = outletHtml.match(/It has (\d+) stor(?:y|ies) in our data/)
        expect(outlet.storyCount).not.toBeNull()
        expect(Number(match?.[1])).toBe(outlet.storyCount as number)
      }
    })

    test('has the method note, snapshot date, links and sitemap entry', () => {
      expect(html).not.toContain('self.__next_f')
      expect(html).not.toMatch(/<script[^>]+src="\/_next\/static\/[^"]+\.js/)
      for (const text of [
        'src/lib/news-sources.ts',
        'AllSides',
        'Media Bias/Fact Check',
        'rough grouping',
        'not a rating of quality, accuracy or truth',
        'not every outlet that exists',
        'Snapshot date:',
      ]) {
        expect(html).toContain(text)
      }
      expect(html).toContain('data-snapshot-date')
      const openData = readStaticJson<{ snapshotUpdatedAt?: unknown }>('open-data.json')
      expect(html).toContain(formatSnapshotDate(openData?.snapshotUpdatedAt))
      expect(html).toContain('href="/"')
      expect(html).toMatch(/href="\/outlets\/?"/)
      expect(html).toMatch(/href="\/free-ground-news-alternative\/?"/)
      expect(html).toContain('<link rel="canonical"')
      expect(html).toContain('property="og:title"')
      expect(html).toContain('property="og:description"')
      const outletsHtml = fs.readFileSync(path.join(OUT, 'outlets', 'index.html'), 'utf8')
      expect(outletsHtml).toMatch(/href="\/media-bias-chart\/?"/)
      const sitemap = fs.readFileSync(path.join(OUT, 'sitemap.xml'), 'utf8')
      expect(sitemap).toContain('<loc>https://neutralwire.org/media-bias-chart</loc>')
    })
  })
}
