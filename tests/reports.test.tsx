/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  buildDailyReports,
  formatReportDate,
  reportHeadline,
  utcDateKey,
} from '../src/lib/reports-core.mjs'
import { readReportsData, type ReportDay, type ReportsData } from '../src/lib/reports-data'
import { ReportsIndexView } from '../src/app/reports/page'
import {
  DailyReportView,
  buildReportPageMetadata,
} from '../src/app/reports/[date]/page'
import { buildSitemapEntries } from '../src/lib/sitemap-entries'
import { buildNewsSitemapXml } from '../src/lib/news-sitemap'
import { isStaticContentPage, stripNextRuntime } from '../scripts/static-page-transform.mjs'

function ts(iso: string): number {
  return Date.parse(iso)
}

function rawStory(
  id: string,
  latestSeen: number,
  outlets: { id: string; name: string; rating?: string }[],
) {
  return {
    id,
    title: `Story ${id}`,
    latestSeen,
    outlets: outlets.map((outlet) => ({ ...outlet })),
    counts: {
      left: outlets.filter((o) => o.rating === 'left').length,
      center: outlets.filter((o) => o.rating === 'center').length,
      right: outlets.filter((o) => o.rating === 'right').length,
    },
  }
}

const OPEN_DATA = {
  stories: [
    rawStory('old', ts('2026-12-01T10:00:00Z'), [
      { id: 'a', name: 'A', rating: 'left' },
      { id: 'b', name: 'B', rating: 'right' },
    ]),
    rawStory('day1-top', ts('2026-12-28T10:00:00Z'), [
      { id: 'a', name: 'A', rating: 'left' },
      { id: 'b', name: 'B', rating: 'left' },
      { id: 'c', name: 'C', rating: 'center' },
      { id: 'd', name: 'D', rating: 'right' },
    ]),
    rawStory('day1-second', ts('2026-12-28T09:00:00Z'), [
      { id: 'a', name: 'A', rating: 'left' },
      { id: 'c', name: 'C', rating: 'center' },
    ]),
    rawStory('day1-single', ts('2026-12-28T08:00:00Z'), [
      { id: 'c', name: 'C', rating: 'center' },
    ]),
    rawStory('day3-top', ts('2026-12-30T12:00:00Z'), [
      { id: 'a', name: 'A', rating: 'left' },
      { id: 'b', name: 'B', rating: 'right' },
      { id: 'd', name: 'D', rating: 'right' },
    ]),
    // A story dated 30 days before 30 Dec is outside the 30-day window.
    rawStory('too-old', ts('2026-11-30T23:00:00Z'), [
      { id: 'a', name: 'A', rating: 'left' },
      { id: 'b', name: 'B', rating: 'right' },
    ]),
  ],
}

describe('daily report builder', () => {
  test('groups by UTC latestSeen date, skips empty days and keeps a 30-day window', () => {
    const data = buildDailyReports(OPEN_DATA, { days: 30 }) as { days: ReportDay[] }
    expect(data.days.map((day) => day.date)).toEqual(['2026-12-01', '2026-12-28', '2026-12-30'])
    const first = data.days[1]
    expect(first.previousDate).toBe('2026-12-01')
    expect(first.nextDate).toBe('2026-12-30')
    expect(data.days[2].previousDate).toBe('2026-12-28')
    expect(data.days[2].nextDate).toBeNull()

    const day = first
    expect(day.storyCount).toBe(3)
    expect(day.outletCount).toBe(4)
    expect(day.storiesByLean).toEqual({ left: 2, center: 3, right: 1 })
    expect(day.headline).toBe('How 4 outlets split the news on 28 December 2026')
    expect(day.topStories.map((story) => story.id)).toEqual([
      'day1-top',
      'day1-second',
      'day1-single',
    ])
    expect(day.topStories[0].counts).toEqual({ left: 2, center: 1, right: 1 })
    expect(day.topStories[1].counts).toEqual({ left: 1, center: 1, right: 0 })
  })

  test('limits to the newest 30 days ending at the newest story date', () => {
    const data = buildDailyReports(OPEN_DATA, { days: 2 }) as { days: ReportDay[] }
    expect(data.days.map((day) => day.date)).toEqual(['2026-12-30'])
    const single = buildDailyReports(
      {
        stories: [
          rawStory('only', ts('2026-12-29T00:00:00Z'), [
            { id: 'a', name: 'A', rating: 'left' },
          ]),
        ],
      },
      { days: 30 },
    ) as { days: ReportDay[] }
    expect(single.days).toHaveLength(1)
    expect(single.days[0].headline).toBe('How 1 outlet splits the news on 29 December 2026')
  })

  test('caps top stories at 5 and returns no days for empty data', () => {
    const stories = Array.from({ length: 8 }, (_, i) =>
      rawStory(`s${i}`, ts(`2026-12-29T0${i}:00:00Z`), [
        { id: 'a', name: 'A', rating: 'left' },
        { id: 'b', name: 'B', rating: 'right' },
      ]),
    )
    const data = buildDailyReports({ stories }) as { days: ReportDay[] }
    expect(data.days[0].topStories).toHaveLength(5)
    expect(data.days[0].storyCount).toBe(8)
    expect(buildDailyReports({ stories: [] }).days).toEqual([])
    expect(utcDateKey(ts('2026-12-29T23:59:59Z'))).toBe('2026-12-29')
    expect(formatReportDate('2026-12-29')).toBe('29 December 2026')
    expect(reportHeadline('2026-12-29', 96)).toBe(
      'How 96 outlets split the news on 29 December 2026',
    )
  })
})

describe('/reports views and metadata', () => {
  const data = buildDailyReports(OPEN_DATA, { days: 30 }) as ReportsData
  data.updatedAt = '2026-12-30T00:00:00Z'
  const day = data.days.find((row) => row.date === '2026-12-28')!

  test('day page shows headline, counts, CSS lean bars, top stories, method and day links', () => {
    const html = renderToStaticMarkup(<DailyReportView day={day} />)
    expect(html).toContain('data-daily-report="2026-12-28"')
    expect(html).toContain('28 December 2026')
    expect(html).toContain('How 4 outlets split the news on 28 December 2026')
    expect(html).toContain('data-report-count-stories')
    expect(html).toContain('>3<')
    expect(html).toContain('data-report-count-outlets')
    expect(html).toContain('>4<')
    expect(html).toContain('data-report-lean-count="left">2<')
    expect(html).toContain('data-report-lean-count="center">3<')
    expect(html).toContain('data-report-lean-count="right">1<')
    expect(html).toContain('data-report-lean-bar="left"')
    expect(html).toContain('data-report-lean-percent="33"')
    expect(html).toContain('data-report-lean-percent="50"')
    expect(html).toContain('data-report-lean-percent="17"')
    expect(html).toContain('data-split-left-percent="33"')
    expect(html).toContain('data-split-center-percent="50"')
    expect(html).toContain('data-split-right-percent="17"')
    expect(html).toContain('style="width:33%"')
    expect(html).toContain('style="width:50%"')
    expect(html).toContain('style="width:17%"')
    expect(html).toContain('href="/method"')
    expect(html).toContain('data-report-story="day1-top"')
    expect(html).toContain('href="/story/day1-top"')
    expect(html).toContain('data-report-story-lean="left"')
    expect(html).toContain('Left: <strong class="font-semibold text-foreground">2</strong>')
    expect(html).toContain('What this shows')
    expect(html).toContain('snapshot count')
    expect(html).toContain('not a judgement')
    expect(html).toContain('data-report-prev')
    expect(html).toContain('href="/reports/2026-12-01"')
    expect(html).toContain('data-report-next')
    expect(html).toContain('href="/reports/2026-12-30"')
    const firstHtml = renderToStaticMarkup(<DailyReportView day={data.days[0]} />)
    expect(firstHtml).not.toContain('data-report-prev')
    expect(firstHtml).toContain('data-report-next')
    const lastHtml = renderToStaticMarkup(<DailyReportView day={data.days[data.days.length - 1]} />)
    expect(lastHtml).toContain('data-report-prev')
    expect(lastHtml).not.toContain('data-report-next')
    expect(html).toContain('href="/compare"')
    expect(html).toContain('href="/media-bias-chart"')
    expect(html).toContain('href="/reports"')
    expect(html).toContain('application/ld+json')
    expect(html).not.toContain('self.__next_f')
    expect(html).not.toMatch(/<script(?![^>]*application\/ld\+json)/)
    expect(html).not.toContain('onclick')
  })

  test('archive lists newest day first with links to each day', () => {
    const html = renderToStaticMarkup(<ReportsIndexView data={data} />)
    expect(html).toContain('Daily coverage reports')
    expect(html).toContain('data-reports-archive')
    expect(html).toContain('href="/reports/2026-12-30"')
    expect(html).toContain('href="/reports/2026-12-28"')
    expect(html.indexOf('data-report-row="2026-12-30"')).toBeLessThan(
      html.indexOf('data-report-row="2026-12-28"'),
    )
    expect(html).toContain('href="/compare"')
    expect(html).toContain('href="/media-bias-chart"')
    expect(html).not.toContain('self.__next_f')
  })

  test('metadata, static transform and sitemap rules', () => {
    const meta = buildReportPageMetadata(day)
    expect(meta.title).toContain('How 4 outlets split the news on 28 December 2026')
    expect(meta.canonical).toBe('/reports/2026-12-28')
    expect(meta.description).toContain('snapshot')

    expect(isStaticContentPage('reports/index.html')).toBe(true)
    expect(isStaticContentPage('reports/2026-12-28/index.html')).toBe(true)
    expect(isStaticContentPage('reports/archive/index.html')).toBe(false)
    const stripped = stripNextRuntime(
      '<script src="/_next/static/chunks/app.js"></script>' +
        '<script>self.__next_f.push([1,"x"])</script>' +
        '<script type="application/ld+json">{"a":1}</script><p>ok</p>',
    )
    expect(stripped).not.toContain('_next/static')
    expect(stripped).not.toContain('self.__next_f')
    expect(stripped).toContain('application/ld+json')

    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: [],
      stories: [],
      reportDates: ['2026-12-28', '2026-12-28', 'bad-date', '2026-12-30'],
    })
    const reportUrls = entries
      .map((entry) => entry.url)
      .filter((url) => url === 'https://neutralwire.org/reports' || url.startsWith('https://neutralwire.org/reports/'))
    expect(reportUrls).toEqual([
      'https://neutralwire.org/reports',
      'https://neutralwire.org/reports/2026-12-28',
      'https://neutralwire.org/reports/2026-12-30',
    ])
    const news = buildNewsSitemapXml(
      [{ id: 's1', title: 'Story', latestSeen: Date.now(), outlets: ['BBC News'] }],
      Date.now(),
      'https://neutralwire.org',
    )
    expect(news.xml).not.toContain('/reports')
  })

  test('refresh IndexNow step adds built report index and day URLs', () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), 'scripts', 'indexnow-refresh.mjs'),
      'utf8',
    )
    expect(source).toContain("path.join(ROOT, 'out', 'reports')")
    expect(source).toContain('${ORIGIN}/reports`')
    expect(source).toContain('${ORIGIN}/reports/${entry.name}')
    expect(source).toContain('/^\\d{4}-\\d{2}-\\d{2}$/')
  })
})

const REPORTS_FILE = path.join(process.cwd(), 'public', 'data', 'reports.json')
const OPEN_DATA_FILE = path.join(process.cwd(), 'public', 'data', 'open-data.json')
const STORIES_DIR = path.join(process.cwd(), 'public', 'data', 'stories')
const OUT = path.join(process.cwd(), 'out')

if (fs.existsSync(REPORTS_FILE) && fs.existsSync(OPEN_DATA_FILE)) {
  test('sample day counts match the raw story snapshot files', () => {
    const reports = readReportsData()
    expect(reports.days.length).toBeGreaterThan(0)
    const sample = reports.days[reports.days.length - 1]
    interface RawReportStory {
      id: string
      title: string
      latestSeen: number
      outletKeys: Set<string>
      counts: { left: number; center: number; right: number }
    }
    const raw: RawReportStory[] = []
    for (const name of fs.readdirSync(STORIES_DIR)) {
      if (!name.endsWith('.json')) continue
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(STORIES_DIR, name), 'utf8'))
        const topic = parsed?.topic || parsed
        const latestSeen = Number(topic?.latestSeen)
        const id = name.replace(/\.json$/, '')
        const title = typeof topic?.title === 'string' ? topic.title.trim() : ''
        if (!id || !title || !Number.isFinite(latestSeen) || latestSeen <= 0) continue
        if (utcDateKey(latestSeen) !== sample.date) continue
        const articles = Array.isArray(topic.articles) ? topic.articles : []
        const outletKeys = new Set<string>()
        const counts = { left: 0, center: 0, right: 0 }
        for (const article of articles) {
          if (!article || typeof article !== 'object') continue
          const key = String(article.sourceId || article.sourceName || '').trim().toLowerCase()
          if (!key || outletKeys.has(key)) continue
          outletKeys.add(key)
          if (article.leaning === 'left' || article.leaning === 'center' || article.leaning === 'right') {
            counts[article.leaning] += 1
          }
        }
        raw.push({ id, title, latestSeen, outletKeys, counts })
      } catch {
        // Ignore a malformed snapshot file.
      }
    }
    expect(raw.length).toBeGreaterThan(0)
    const allOutlets = new Set()
    const storiesByLean = { left: 0, center: 0, right: 0 }
    for (const story of raw) {
      for (const key of story.outletKeys) allOutlets.add(key)
      for (const lean of ['left', 'center', 'right'] as const) {
        if (story.counts[lean] > 0) storiesByLean[lean] += 1
      }
    }
    const spread = (c: { left: number; center: number; right: number }) =>
      Math.max(c.left, c.center, c.right) - Math.min(c.left, c.center, c.right)
    const total = (c: { left: number; center: number; right: number }) =>
      c.left + c.center + c.right
    const expectedTop = [...raw]
      .sort((a, b) => {
        const s = spread(b.counts) - spread(a.counts)
        if (s !== 0) return s
        const t = total(b.counts) - total(a.counts)
        if (t !== 0) return t
        if (a.latestSeen !== b.latestSeen) return b.latestSeen - a.latestSeen
        return a.id.localeCompare(b.id)
      })
      .slice(0, 5)
      .map((story) => ({ id: story.id, counts: story.counts }))

    expect(sample.storyCount).toBe(raw.length)
    expect(sample.outletCount).toBe(allOutlets.size)
    expect(sample.storiesByLean).toEqual(storiesByLean)
    expect(sample.topStories.map((story) => ({ id: story.id, counts: story.counts }))).toEqual(
      expectedTop,
    )
    console.log(
      `[reports] sample ${sample.date}: ${sample.storyCount} stories, ${sample.outletCount} outlets match raw data`,
    )
  })

  test('generated reports match the open-data snapshot for every report day', () => {
    const openData = JSON.parse(fs.readFileSync(OPEN_DATA_FILE, 'utf8'))
    const expected = buildDailyReports(openData, { days: 30 }).days
    const actual = readReportsData().days
    expect(actual.map((day) => day.date)).toEqual(expected.map((day) => day.date))
    for (let i = 0; i < expected.length; i++) {
      expect(actual[i].storyCount).toBe(expected[i].storyCount)
      expect(actual[i].outletCount).toBe(expected[i].outletCount)
      expect(actual[i].storiesByLean).toEqual(expected[i].storiesByLean)
      expect(actual[i].topStories).toEqual(expected[i].topStories)
      expect(actual[i].headline).toBe(expected[i].headline)
    }
  })
}

if (fs.existsSync(REPORTS_FILE) && fs.existsSync(path.join(OUT, 'reports', 'index.html'))) {
  describe('built daily reports', () => {
    test('build has archive, day pages, prev/next links and valid story links', () => {
      const reports = readReportsData()
      const archive = fs.readFileSync(path.join(OUT, 'reports', 'index.html'), 'utf8')
      expect(archive).toContain('data-reports-index')
      expect(archive).toContain('data-reports-archive')
      for (const day of reports.days) {
        expect(archive).toContain(`href="/reports/${day.date}"`)
        const file = path.join(OUT, 'reports', day.date, 'index.html')
        expect(fs.existsSync(file)).toBe(true)
        const html = fs.readFileSync(file, 'utf8')
        expect(html).toContain(`data-daily-report="${day.date}"`)
        expect(html).toContain(day.headline)
        expect(html).toContain('What this shows')
        expect(html).toContain('snapshot count')
        expect(html).not.toContain('self.__next_f')
        expect(html).toContain('href="/compare"')
        expect(html).toContain('href="/media-bias-chart"')
        if (day.previousDate) expect(html).toContain(`href="/reports/${day.previousDate}"`)
        if (day.nextDate) expect(html).toContain(`href="/reports/${day.nextDate}"`)
        for (const story of day.topStories) {
          expect(html).toContain(`href="/story/${story.id}"`)
          expect(fs.existsSync(path.join(OUT, 'story', story.id, 'index.html'))).toBe(true)
        }
      }
      const dayDirs = fs
        .readdirSync(path.join(OUT, 'reports'), { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(entry.name))
      expect(dayDirs.length).toBe(reports.days.length)
      const sitemap = fs.readFileSync(path.join(OUT, 'sitemap.xml'), 'utf8')
      expect(sitemap).toContain('https://neutralwire.org/reports</loc>')
      for (const day of reports.days) {
        expect(sitemap).toContain(`https://neutralwire.org/reports/${day.date}</loc>`)
      }
      const newsSitemap = path.join(OUT, 'news-sitemap.xml')
      if (fs.existsSync(newsSitemap)) {
        expect(fs.readFileSync(newsSitemap, 'utf8')).not.toContain('/reports')
      }
      console.log(`[reports] built ${dayDirs.length} day pages`)
    })

    test('home links to /reports near the compare strip and in the footer', () => {
      const home = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8')
      expect(home).toContain('data-home-compare-strip')
      expect(home).toContain('data-home-reports-link')
      expect(home).toContain('href="/reports"')
      const footer = home.slice(home.lastIndexOf('<footer'))
      expect(footer).toContain('href="/reports"')
    })
  })
}
