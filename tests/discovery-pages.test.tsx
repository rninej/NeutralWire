/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { buildDateArchive } from '../src/lib/date-archive-core.mjs'
import { buildOutletStoriesIndex } from '../src/lib/outlet-stories-core.mjs'
import { DateArchiveIndexView } from '../src/app/date/page'
import { DateArchiveDayView } from '../src/app/date/[date]/page'
import {
  buildOutletGroupedStoriesFromList,
  outletPageHref,
} from '../src/lib/outlet-pages'
import { buildSitemapEntries } from '../src/lib/sitemap-entries'
import { isStaticContentPage } from '../scripts/static-page-transform.mjs'

const OUT = path.join(process.cwd(), 'out')
const DATA = path.join(process.cwd(), 'public', 'data')

function ts(iso: string): number {
  return Date.parse(iso)
}

const OPEN_DATA = {
  outlets: [
    { id: 'bbc', name: 'BBC News', rating: 'center' },
    { id: 'cnn', name: 'CNN', rating: 'left' },
  ],
  stories: [
    {
      id: 'older',
      title: 'Older story',
      latestSeen: ts('2026-12-27T09:00:00Z'),
      outlets: [{ id: 'cnn', name: 'CNN', rating: 'left', url: 'https://cnn.com/a' }],
    },
    {
      id: 'newer',
      title: 'Newer story',
      latestSeen: ts('2026-12-28T10:00:00Z'),
      outlets: [
        { id: 'bbc', name: 'BBC News', rating: 'center', url: 'https://bbc.com/a' },
        { id: 'cnn', name: 'CNN', rating: 'left', url: 'https://cnn.com/b' },
      ],
    },
    {
      id: 'same-day',
      title: 'Same day story',
      latestSeen: ts('2026-12-28T08:00:00Z'),
      outlets: [{ id: 'bbc', name: 'BBC News', rating: 'center', url: 'https://bbc.com/b' }],
    },
  ],
}

describe('dated archive', () => {
  test('groups every story by UTC day, newest day and newest story first', () => {
    const archive = buildDateArchive(OPEN_DATA) as {
      days: { date: string; storyCount: number; stories: { id: string }[] }[]
    }
    expect(archive.days.map((day) => day.date)).toEqual(['2026-12-28', '2026-12-27'])
    expect(archive.days[0].storyCount).toBe(2)
    expect(archive.days[0].stories.map((story) => story.id)).toEqual(['newer', 'same-day'])
    expect(archive.days[1].stories.map((story) => story.id)).toEqual(['older'])
  })

  test('index lists days newest first and day pages show outlet, lean and link plus prev/next', () => {
    const archive = buildDateArchive(OPEN_DATA) as never
    const indexHtml = renderToStaticMarkup(<DateArchiveIndexView data={archive} />)
    expect(indexHtml).toContain('data-date-archive')
    expect(indexHtml.indexOf('data-date-row="2026-12-28"')).toBeLessThan(
      indexHtml.indexOf('data-date-row="2026-12-27"'),
    )
    expect(indexHtml).toMatch(/href="\/date\/2026-12-28\/?"/)
    expect(indexHtml).not.toContain('self.__next_f')

    const day = {
      date: '2026-12-27',
      humanDate: '27 December 2026',
      storyCount: 1,
      stories: [
        {
          id: 'older',
          title: 'Older story',
          latestSeen: ts('2026-12-27T09:00:00Z'),
          outlets: [
            { id: 'cnn', name: 'CNN', rating: 'left' as const, url: 'https://cnn.com/a' },
          ],
        },
      ],
      previousDate: null,
      nextDate: '2026-12-28',
    }
    const html = renderToStaticMarkup(<DateArchiveDayView day={day} />)
    expect(html).toContain('data-date-archive-day="2026-12-27"')
    expect(html).toMatch(/href="\/story\/older\/?"/)
    expect(html).toContain('https://cnn.com/a')
    expect(html).toContain('CNN')
    expect(html).toContain('Left')
    expect(html).toContain('data-date-next')
    expect(html).toContain('href="/date/2026-12-28"')
    expect(html).not.toContain('data-date-prev')
    expect(html).not.toContain('self.__next_f')
  })

  test('sitemap includes date index and every dated day, date HTML is static content', () => {
    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: [],
      stories: [],
      dateDates: ['2026-12-28', '2026-12-28', 'bad-date', '2026-12-27'],
    })
    const urls = entries.map((entry) => entry.url)
    expect(urls).toContain('https://neutralwire.org/date')
    expect(urls).toContain('https://neutralwire.org/date/2026-12-28')
    expect(urls).toContain('https://neutralwire.org/date/2026-12-27')
    expect(urls.filter((url) => url.includes('/date/2026-12-28')).length).toBe(1)
    expect(isStaticContentPage('date/index.html')).toBe(true)
    expect(isStaticContentPage('date/2026-12-28/index.html')).toBe(true)
    expect(isStaticContentPage('outlet/bbc-news/page/2/index.html')).toBe(true)
  })
})

describe('outlet story index and grouped pagination', () => {
  test('index groups stories per outlet newest first and story More from excludes itself', () => {
    const index = buildOutletStoriesIndex(OPEN_DATA) as unknown as {
      outlets: Record<string, { stories: { id: string }[] }>
    }
    expect(index.outlets.bbc.stories.map((story) => story.id)).toEqual(['newer', 'same-day'])
    expect(index.outlets.cnn.stories.map((story) => story.id)).toEqual(['newer', 'older'])
  })

  test('groups outlet stories by day and paginates both ways', () => {
    const list = [
      { id: 'a', title: 'A', latestSeen: ts('2026-12-28T12:00:00Z') },
      { id: 'b', title: 'B', latestSeen: ts('2026-12-28T09:00:00Z') },
      { id: 'c', title: 'C', latestSeen: ts('2026-12-27T12:00:00Z') },
    ]
    const page1 = buildOutletGroupedStoriesFromList(list, 1, 2)
    expect(page1.totalPages).toBe(2)
    expect(page1.groups.map((group) => group.date)).toEqual(['2026-12-28'])
    expect(page1.groups[0].stories.map((story) => story.id)).toEqual(['a', 'b'])
    const page2 = buildOutletGroupedStoriesFromList(list, 2, 2)
    expect(page2.groups.map((group) => group.date)).toEqual(['2026-12-27'])
    expect(outletPageHref('bbc-news', 1)).toBe('/outlet/bbc-news')
    expect(outletPageHref('bbc-news', 2)).toBe('/outlet/bbc-news/page/2')
  })
})

const DATE_FILE = path.join(DATA, 'date-archive.json')
const OUTLET_FILE = path.join(DATA, 'outlet-stories.json')

if (fs.existsSync(DATE_FILE) && fs.existsSync(OUTLET_FILE) && fs.existsSync(path.join(OUT, 'index.html'))) {
  describe('built discovery pages', () => {
    const archive = JSON.parse(fs.readFileSync(DATE_FILE, 'utf8')) as {
      days: { date: string; stories: { id: string }[] }[]
    }
    const outletIndex = JSON.parse(fs.readFileSync(OUTLET_FILE, 'utf8')) as {
      outlets: Record<string, { stories: { id: string }[] }>
    }

    test('every dated story has a live static date page and sitemap entry', () => {
      const sitemap = fs.readFileSync(path.join(OUT, 'sitemap.xml'), 'utf8')
      expect(archive.days.length).toBeGreaterThan(0)
      expect(sitemap).toContain('<loc>https://neutralwire.org/date</loc>')
      for (const day of archive.days) {
        const file = path.join(OUT, 'date', day.date, 'index.html')
        expect(fs.existsSync(file)).toBe(true)
        expect(sitemap).toContain(`<loc>https://neutralwire.org/date/${day.date}</loc>`)
      }
      const sample = archive.days[0]
      const html = fs.readFileSync(path.join(OUT, 'date', sample.date, 'index.html'), 'utf8')
      expect(html).not.toContain('self.__next_f')
      expect(html).not.toMatch(/<script[^>]+src="\/_next\/static\/[^"]+\.js/)
      for (const story of sample.stories.slice(0, 3)) {
        expect(html).toContain(`href="/story/${story.id}/"`)
      }
      const reportHtml = fs.readFileSync(path.join(OUT, 'reports', sample.date, 'index.html'), 'utf8')
      expect(reportHtml).toContain(`href="/date/${sample.date}"`)
    })

    test('story page has More from outlet with newest 3 other links only', () => {
      const story = archive.days.flatMap((day) => day.stories)[0]
      const html = fs.readFileSync(path.join(OUT, 'story', story.id, 'index.html'), 'utf8')
      expect(html).toContain('data-more-from-outlet')
      expect(html).toContain('More from ')
      const match = /data-more-from-outlet[\s\S]*?<ul[^>]*>([\s\S]*?)<\/ul>/.exec(html)
      expect(match).not.toBeNull()
      const links = [...match![1].matchAll(/href="\/story\/([^"/]+)\/?"/g)].map((m) => m[1])
      expect(links.length).toBe(3)
      expect(links).not.toContain(story.id)
      expect(new Set(links).size).toBe(3)
    })

    test('outlet page has grouped list and paginated subpage links both ways', () => {
      const entry = Object.values(outletIndex.outlets).find(
        (outlet) => outlet.stories.length > 50,
      )
      expect(entry).toBeDefined()
      const storyId = entry!.stories[0].id
      const html = fs.readFileSync(path.join(OUT, 'story', storyId, 'index.html'), 'utf8')
      expect(html).toContain('More from ')
      const outletDir = path.join(OUT, 'outlet')
      const slugs = fs
        .readdirSync(outletDir, { withFileTypes: true })
        .filter((dir) => dir.isDirectory())
        .map((dir) => dir.name)
      const slug = slugs.find((name) =>
        fs.existsSync(path.join(outletDir, name, 'page', '2', 'index.html')),
      )
      expect(slug).toBeDefined()
      const outletHtml = fs.readFileSync(path.join(outletDir, slug!, 'index.html'), 'utf8')
      expect(outletHtml).toContain('data-outlet-story-groups')
      expect(outletHtml).toContain('data-outlet-pagination')
      expect(outletHtml).toMatch(/rel="next"[^>]*href="\/outlet\/[^"]+\/page\/2\/?"/)
      const page2Html = fs.readFileSync(
        path.join(outletDir, slug!, 'page', '2', 'index.html'),
        'utf8',
      )
      expect(page2Html).toMatch(new RegExp(`rel="prev"[^>]*href="/outlet/${slug}/?"`))
      expect(page2Html).not.toContain('self.__next_f')
    })
  })
}
