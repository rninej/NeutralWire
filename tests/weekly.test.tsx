/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  buildDailyReports,
  buildWeeklyReports,
  formatIsoWeekRange,
  isoWeekKey,
  isoWeekStartFromKey,
  isoWeekStartKey,
} from '../src/lib/reports-core.mjs'
import { buildFeedCatalog, renderFeedXml, validateRssXml } from '../src/lib/feeds-core.mjs'
import { buildSitemapEntries } from '../src/lib/sitemap-entries'
import { isStaticContentPage } from '../scripts/static-page-transform.mjs'
import {
  readWeeklyData,
  type WeekReport,
  type WeeklyData,
} from '../src/lib/weekly-data'
import { WeeklyReportView, buildWeekPageMetadata } from '../src/app/week/[week]/page'
import { WeeksIndexView } from '../src/app/week/page'
import { DailyReportView } from '../src/app/reports/[date]/page'

function ts(iso: string): number {
  return Date.parse(iso)
}

const OUTLET_LEAN: Record<string, string> = {
  alpha: 'left',
  beta: 'left',
  gamma: 'center',
  delta: 'right',
}

function rawStory(id: string, latestSeen: number, outlets: string[]) {
  const rows = outlets.map((key) => ({
    id: key,
    name: key.charAt(0).toUpperCase() + key.slice(1),
    rating: OUTLET_LEAN[key],
  }))
  return {
    id,
    title: `Story ${id}`,
    latestSeen,
    outlets: rows,
    counts: {
      left: rows.filter((o) => o.rating === 'left').length,
      center: rows.filter((o) => o.rating === 'center').length,
      right: rows.filter((o) => o.rating === 'right').length,
    },
  }
}

const OPEN_DATA = {
  stories: [
    rawStory('old-w51', ts('2026-12-20T09:00:00Z'), ['alpha', 'beta']),
    rawStory('s1', ts('2026-12-28T10:00:00Z'), ['alpha', 'beta', 'gamma', 'delta']),
    rawStory('s2', ts('2026-12-28T08:00:00Z'), ['alpha', 'gamma']),
    rawStory('s3', ts('2026-12-29T09:00:00Z'), ['beta', 'delta']),
    rawStory('s4', ts('2026-12-30T09:00:00Z'), ['alpha', 'beta', 'gamma', 'delta']),
    rawStory('s5', ts('2026-12-31T09:00:00Z'), ['gamma', 'delta']),
    rawStory('s6', ts('2027-01-01T09:00:00Z'), ['alpha', 'beta', 'gamma', 'delta']),
    rawStory('s7', ts('2027-01-02T09:00:00Z'), ['alpha', 'gamma']),
    rawStory('s8', ts('2027-01-03T09:00:00Z'), ['alpha', 'beta', 'gamma', 'delta']),
  ],
}

function fixtureWeekly(): WeeklyData {
  return buildWeeklyReports(OPEN_DATA, { days: 30 }) as unknown as WeeklyData
}

describe('weekly report builder and ISO week maths', () => {
  test('ISO week helpers find Monday, Sunday and the week key', () => {
    expect(isoWeekKey('2026-12-29')).toBe('2026-W53')
    expect(isoWeekKey('2027-01-03')).toBe('2026-W53')
    expect(isoWeekStartKey('2026-12-29')).toBe('2026-12-28')
    expect(isoWeekStartFromKey('2026-W53')).toBe('2026-12-28')
    expect(formatIsoWeekRange('2026-W53')).toBe('28 December 2026 – 3 January 2027')
  })

  test('week story counts add up across the seven day pages', () => {
    const data = fixtureWeekly()
    expect(data.weeks.map((week) => week.key)).toEqual(['2026-W53', '2026-W51'])
    const week = data.weeks[0]
    expect(week.days).toHaveLength(7)
    expect(week.days.map((day) => day.date)).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ])
    expect(week.days.every((day) => day.hasPage)).toBe(true)
    expect(week.days.reduce((sum, day) => sum + day.storyCount, 0)).toBe(week.storyCount)
    expect(week.storyCount).toBe(8)
    expect(week.outletCount).toBe(4)
    expect(week.storiesByLean).toEqual({ left: 7, center: 7, right: 6 })
    expect(week.leanSplit.total).toBe(20)
    expect(week.leanSplit.percents).toEqual({ left: 35, center: 35, right: 30 })
    expect(
      week.leanSplit.percents.left +
        week.leanSplit.percents.center +
        week.leanSplit.percents.right,
    ).toBe(100)
  })

  test('matches the same stories grouped by daily reports', () => {
    const daily = buildDailyReports(OPEN_DATA, { days: 30 }).days
    const weekly = fixtureWeekly().weeks
    const week = weekly.find((row) => row.key === '2026-W53')!
    const dailyInWeek = daily.filter((day) => isoWeekKey(day.date) === '2026-W53')
    expect(dailyInWeek.reduce((sum, day) => sum + day.storyCount, 0)).toBe(week.storyCount)
    expect(dailyInWeek.map((day) => day.date)).toEqual(
      week.days.filter((day) => day.storyCount > 0).map((day) => day.date),
    )
  })

  test('ranks top stories by outlets, widest-spread outlets and top pairs', () => {
    const week = fixtureWeekly().weeks[0]
    expect(week.topStories[0].id).toBe('s8')
    expect(week.topStories[0].outletCount).toBe(4)
    expect(week.topStories[0].outletCount).toBeGreaterThanOrEqual(
      week.topStories[1].outletCount,
    )
    expect(week.topOutlets[0].name).toBe('Gamma')
    expect(week.topOutlets[0].widestSpread).toBe(1)
    expect(week.topOutlets.map((outlet) => outlet.name)).toContain('Alpha')
    expect(week.topPairs[0].a.name).toBe('Alpha')
    expect(week.topPairs[0].b.name).toBe('Gamma')
    expect(week.topPairs[0].sharedCount).toBe(6)
  })

  test('week page summary uses real numbers in title and description', () => {
    const week = fixtureWeekly().weeks[0]
    const meta = buildWeekPageMetadata(week)
    for (const text of ['8 stories', '4 outlets', '35% left', '35% centre', '30% right']) {
      expect(meta.title).toContain(text)
      expect(meta.description).toContain(text)
    }
    expect(meta.canonical).toBe('/week/2026-W53')
  })
})

describe('weekly pages and navigation', () => {
  const week = fixtureWeekly().weeks[0]
  const day = buildDailyReports(OPEN_DATA, { days: 30 }).days.find(
    (row) => row.date === '2026-12-28',
  )!

  test('week page shows seven day links, the 100 split, top lists and no client script', () => {
    const html = renderToStaticMarkup(
      <WeeklyReportView week={week} knownPairKeys={new Set(['alpha-vs-gamma'])} />,
    )
    expect(html).toContain('data-week-page="2026-W53"')
    expect(html).toContain('data-week-count-stories')
    expect(html).toContain('data-week-count-outlets')
    expect(html).toContain('data-split-check')
    expect(html).toContain('data-split-total="20"')
    expect(html).toContain('data-split-left-percent="35"')
    expect(html).toContain('data-split-center-percent="35"')
    expect(html).toContain('data-split-right-percent="30"')
    expect((html.match(/data-week-day=/g) || []).length).toBe(7)
    for (const row of week.days) {
      expect(html).toContain(`href="/reports/${row.date}"`)
      expect(html).toContain(`data-week-day-link="${row.date}"`)
    }
    expect(html).toContain('data-week-story="s8"')
    expect(html).toContain('href="/story/s8"')
    expect(html).toContain('href="/outlet/gamma"')
    expect(html).toContain('data-week-pair="alpha-vs-gamma"')
    expect(html).toContain('href="/compare/alpha-vs-gamma"')
    expect(html).toContain('href="/method"')
    expect(html).toContain('href="/feed/week/2026-W53.xml"')
    expect(html).not.toContain('self.__next_f')
    const withoutLd = html.replace(
      /<script[^>]*application\/ld\+json[\s\S]*?<\/script>/g,
      '',
    )
    expect(withoutLd).not.toMatch(/<script/i)
    expect(withoutLd).not.toContain('onclick')
  })

  test('day page links up to its week page', () => {
    const html = renderToStaticMarkup(<DailyReportView day={day as never} />)
    expect(html).toContain('data-report-week-link')
    expect(html).toContain('href="/week/2026-W53"')
    expect(html).toContain('data-report-week-link-bottom')
  })

  test('week index lists every week newest first with RSS and page links', () => {
    const data = fixtureWeekly()
    const html = renderToStaticMarkup(<WeeksIndexView data={data} />)
    expect(html).toContain('data-weeks-index')
    expect(html).toContain('data-week-row="2026-W53"')
    expect(html).toContain('data-week-row="2026-W51"')
    expect(html.indexOf('data-week-row="2026-W53"')).toBeLessThan(
      html.indexOf('data-week-row="2026-W51"'),
    )
    for (const row of data.weeks) {
      expect(html).toContain(`href="/week/${row.key}"`)
      expect(html).toContain(`href="/feed/week/${row.key}.xml"`)
    }
    expect(html).not.toContain('self.__next_f')
  })

  test('static transform marks week index and week pages as static content', () => {
    expect(isStaticContentPage('week/index.html')).toBe(true)
    expect(isStaticContentPage('week/2026-W53/index.html')).toBe(true)
    expect(isStaticContentPage('week/2026-W53/extra/index.html')).toBe(false)
  })
})

describe('weekly feeds, sitemap and IndexNow wiring', () => {
  const weekly = fixtureWeekly()

  test('weekly feed is valid RSS 2.0 with the week story items', () => {
    const catalog = buildFeedCatalog(OPEN_DATA, {
      weeklyReports: weekly,
      updatedAt: '2027-01-03T12:00:00.000Z',
    })
    expect(catalog.weeks.map((feed) => feed.key)).toEqual(['2026-W53', '2026-W51'])
    const feed = catalog.weeks[0]
    expect(feed.feedPath).toBe('/feed/week/2026-W53.xml')
    expect(feed.pagePath).toBe('/week/2026-W53')
    expect(feed.count).toBe(8)
    const xml = renderFeedXml(feed)
    const checked = validateRssXml(xml)
    expect(checked).toEqual({ ok: true, error: '', itemCount: 8 })
    expect(xml).toContain('<rss version="2.0"')
    expect(xml).toContain('<link>https://neutralwire.org/week/2026-W53</link>')
    expect(xml).toContain('https://neutralwire.org/feed/week/2026-W53.xml')
    expect(xml).toContain('Story s8')
    expect(xml).toContain('<pubDate>')
    expect(xml).toContain('<guid isPermaLink="false">s8</guid>')
  })

  test('sitemap lists /week, each week page and each week feed', () => {
    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: [],
      stories: [],
      weekKeys: ['2026-W53', '2026-W51', 'bad', '2026-W53'],
    })
    const urls = entries.map((entry) => entry.url)
    expect(urls).toContain('https://neutralwire.org/week')
    expect(urls).toContain('https://neutralwire.org/week/2026-W53')
    expect(urls).toContain('https://neutralwire.org/week/2026-W51')
    expect(urls).toContain('https://neutralwire.org/feed/week/2026-W53.xml')
    expect(urls).toContain('https://neutralwire.org/feed/week/2026-W51.xml')
    expect(urls.filter((url) => url === 'https://neutralwire.org/week/2026-W53').length).toBe(1)
    expect(urls.some((url) => url.includes('bad'))).toBe(false)
  })

  test('IndexNow refresh script adds week pages and week feeds', () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), 'scripts', 'indexnow-refresh.mjs'),
      'utf8',
    )
    expect(source).toContain("path.join(ROOT, 'out', 'week')")
    expect(source).toContain('${ORIGIN}/week`')
    expect(source).toContain('${ORIGIN}/week/${entry.name}')
    expect(source).toContain("'/feed/week'")
  })
})

const OUT = path.join(process.cwd(), 'out')
const WEEKLY_FILE = path.join(process.cwd(), 'public', 'data', 'weekly.json')
if (fs.existsSync(WEEKLY_FILE) && fs.existsSync(path.join(OUT, 'week', 'index.html'))) {
  describe('built weekly reports', () => {
    test('every generated week has a page, index link, feed, sitemap URL and 100 split', () => {
      const weeks = readWeeklyData().weeks
      expect(weeks.length).toBeGreaterThan(0)
      const indexHtml = fs.readFileSync(path.join(OUT, 'week', 'index.html'), 'utf8')
      expect(indexHtml).toContain('data-weeks-index')
      expect(indexHtml).not.toContain('self.__next_f')
      const sitemap = fs.readFileSync(path.join(OUT, 'sitemap.xml'), 'utf8')
      expect(sitemap).toContain('<loc>https://neutralwire.org/week</loc>')
      for (const week of weeks) {
        expect(indexHtml).toContain(`href="/week/${week.key}"`)
        expect(indexHtml).toContain(`href="/feed/week/${week.key}.xml"`)
        expect(sitemap).toContain(`<loc>https://neutralwire.org/week/${week.key}</loc>`)
        expect(sitemap).toContain(
          `<loc>https://neutralwire.org/feed/week/${week.key}.xml</loc>`,
        )
        const weekFile = path.join(OUT, 'week', week.key, 'index.html')
        expect(fs.existsSync(weekFile)).toBe(true)
        const html = fs.readFileSync(weekFile, 'utf8')
        expect(html).toContain(`data-week-page="${week.key}"`)
        expect(html).toContain('data-split-check')
        expect(html).toContain('href="/method"')
        expect(html).not.toContain('self.__next_f')
        const percents = [...html.matchAll(/data-week-lean-percent="(\d+)"/g)].map((m) =>
          Number(m[1]),
        )
        expect(percents).toHaveLength(3)
        expect(percents.reduce((sum, value) => sum + value, 0)).toBe(100)
        const feedFile = path.join(OUT, 'feed', 'week', `${week.key}.xml`)
        expect(fs.existsSync(feedFile)).toBe(true)
        const checked = validateRssXml(fs.readFileSync(feedFile, 'utf8'))
        expect(checked.ok).toBe(true)
        expect(checked.itemCount).toBeGreaterThan(0)
        expect(week.days.reduce((sum, day) => sum + day.storyCount, 0)).toBe(week.storyCount)
      }
      const dayDirs = fs
        .readdirSync(path.join(OUT, 'week'), { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && /^\d{4}-W\d{2}$/.test(entry.name))
      expect(dayDirs.length).toBe(weeks.length)
      console.log(`[weekly] built ${weeks.length} weekly report pages`)
    })

    test('built week day links resolve to existing daily report pages', () => {
      const weeks = readWeeklyData().weeks
      for (const week of weeks) {
        const html = fs.readFileSync(path.join(OUT, 'week', week.key, 'index.html'), 'utf8')
        for (const day of week.days) {
          if (!day.hasPage) continue
          expect(html).toContain(`href="/reports/${day.date}"`)
          expect(fs.existsSync(path.join(OUT, 'reports', day.date, 'index.html'))).toBe(true)
        }
      }
    })
  })
}
