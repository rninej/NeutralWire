/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  AllStoriesView,
  buildAllStoriesMetadata,
} from '../src/components/all-stories-view'
import { LatestStoryLinks } from '../src/components/latest-story-links'
import {
  ALL_STORIES_PER_PAGE,
  allStoriesHref,
  allStoriesPageCount,
  buildAllStoryPages,
} from '../src/lib/all-stories'
import {
  HOME_TOP_STORIES,
  buildTopStories,
  buildTopStoriesSearchIndex,
  buildTopStoriesSearchScript,
} from '../src/lib/top-stories'
import { buildSitemapEntries } from '../src/lib/sitemap-entries'

const OUT = path.join(process.cwd(), 'out')
const HOME = path.join(OUT, 'index.html')
const ALL_STORIES = path.join(OUT, 'all-stories', 'index.html')
const SEARCH_JSON = path.join(OUT, 'top-stories.json')

function makeIndexStories(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `story${i}`,
    title: `Headline ${i}`,
    latestSeen: 1000 + i,
    outlets: [`Fallback ${i}`],
  }))
}

function makeOpenStories(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `story${i}`,
    title: `Headline ${i}`,
    counts: { left: i % 2, center: 1, right: i % 3 },
    outlets: [
      { name: `Outlet ${i}`, rating: 'right' },
      { name: 'BBC News', rating: 'center' },
    ],
  }))
}

function makeFakeElement(id = '') {
  const element = {
    id,
    value: '',
    innerHTML: '',
    textContent: '',
    className: '',
    href: '',
    children: [] as ReturnType<typeof makeFakeElement>[],
    listeners: {} as Record<string, () => void>,
    setAttribute(_name: string, _value: string) {},
    appendChild(child: ReturnType<typeof makeFakeElement>) {
      element.children.push(child)
      return child
    },
    addEventListener(type: string, listener: () => void) {
      element.listeners[type] = listener
    },
  }
  return element
}

describe('all-stories pagination', () => {
  test('splits 1000 stories into 5 pages of 200 and builds page hrefs', () => {
    const stories = Array.from({ length: 1000 }, (_, i) => ({
      id: `story${i}`,
      title: `Story ${i}`,
    }))
    const pages = buildAllStoryPages(stories)
    expect(ALL_STORIES_PER_PAGE).toBe(200)
    expect(pages.length).toBe(5)
    expect(pages.map((p) => p.stories.length)).toEqual([200, 200, 200, 200, 200])
    expect(pages[0].stories[0].id).toBe('story0')
    expect(pages[4].stories[199].id).toBe('story999')
    expect(allStoriesPageCount(1000)).toBe(5)
    expect(allStoriesPageCount(0)).toBe(1)
    expect(allStoriesHref(1)).toBe('/all-stories')
    expect(allStoriesHref(2)).toBe('/all-stories/2')
    expect(buildAllStoryPages([]).length).toBe(1)
  })

  test('all-stories view is plain HTML with story links, previous/next and numbered pages', () => {
    const html = renderToStaticMarkup(
      <AllStoriesView
        page={2}
        totalPages={5}
        totalStories={1000}
        stories={[{ id: 's1', title: 'A headline & <tag>' }]}
      />,
    )
    expect(html).toContain('data-all-stories-page="2"')
    expect(html).toMatch(/href="\/story\/s1\/?"/)
    expect(html).toContain('A headline &amp; &lt;tag&gt;')
    expect(html).toMatch(/rel="prev"[^>]*href="\/all-stories\/?"/)
    expect(html).toMatch(/rel="next"[^>]*href="\/all-stories\/3\/?"/)
    for (const page of [1, 2, 3, 4, 5]) {
      expect(html).toMatch(new RegExp(`href="/all-stories(?:/${page})?/?"`))
    }
    expect(html).not.toContain('<script')
  })

  test('metadata has canonical and OG tags for page 1 and page 2', () => {
    const first = buildAllStoriesMetadata(1, 5, 1000)
    expect(first.alternates?.canonical).toBe('/all-stories')
    expect(String(first.title)).toContain('All stories')
    const second = buildAllStoriesMetadata(2, 5, 1000)
    expect(second.alternates?.canonical).toBe('/all-stories/2')
    expect(String(second.title)).toContain('page 2')
    const og = second.openGraph as Record<string, unknown>
    expect(og.url).toBe('/all-stories/2')
  })

  test('sitemap includes every all-stories page', () => {
    const stories = Array.from({ length: 1000 }, (_, i) => ({ id: `s${i}` }))
    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: [],
      stories,
      maxStories: 1000,
    })
    const urls = entries.map((e) => e.url)
    expect(urls).toContain('https://neutralwire.org/all-stories')
    for (const page of [2, 3, 4, 5]) {
      expect(urls).toContain(`https://neutralwire.org/all-stories/${page}`)
    }
    expect(urls).not.toContain('https://neutralwire.org/all-stories/6')
  })
})

describe('home top stories and search index', () => {
  test('keeps the newest 20 with outlet split, outlets and leans', () => {
    const top = buildTopStories(makeIndexStories(30), makeOpenStories(30), 20)
    expect(HOME_TOP_STORIES).toBe(20)
    expect(top.length).toBe(20)
    expect(top[0].id).toBe('story29')
    expect(top[0].title).toBe('Headline 29')
    expect(top[0].counts).toEqual({ left: 1, center: 1, right: 2 })
    expect(top[0].outlets).toEqual(['Outlet 29', 'BBC News'])
    expect(top[0].leans).toEqual(['left', 'center', 'right'])
    expect(top[0].url).toBe('/story/story29/')
    expect(buildTopStories(makeIndexStories(30), makeOpenStories(30), 0)).toEqual([])
  })

  test('search index has the compact fields and stays far below 200 KB for 20 stories', () => {
    const top = buildTopStories(makeIndexStories(30), makeOpenStories(30), 20)
    const index = buildTopStoriesSearchIndex(top)
    expect(index.stories.length).toBe(20)
    expect(index.stories[0]).toMatchObject({
      id: 'story29',
      title: 'Headline 29',
      url: '/story/story29/',
      outlets: ['Outlet 29', 'BBC News'],
      leans: ['left', 'center', 'right'],
    })
    expect(Buffer.byteLength(JSON.stringify(index))).toBeLessThan(200 * 1024)
  })

  test('search script fetches the JSON only after typing and filters by outlet and lean', async () => {
    const input = makeFakeElement('top-stories-search')
    const list = makeFakeElement('top-stories-list')
    const status = makeFakeElement('top-stories-search-status')
    list.innerHTML = '<li>initial</li>'
    status.textContent = 'Showing the 2 newest stories.'
    const elements: Record<string, ReturnType<typeof makeFakeElement>> = {
      'top-stories-search': input,
      'top-stories-list': list,
      'top-stories-search-status': status,
    }
    const document = {
      getElementById: (id: string) => elements[id] ?? null,
      createElement: (_tag: string) => makeFakeElement(_tag),
    }
    let fetchCalls = 0
    const fetch = async () => {
      fetchCalls += 1
      return {
        ok: true,
        json: async () => ({
          stories: [
            {
              id: 'a',
              title: 'BBC headline',
              url: '/story/a/',
              outlets: ['BBC News'],
              leans: ['center'],
              counts: { left: 0, center: 1, right: 0 },
              percents: { left: 0, center: 100, right: 0 },
            },
            {
              id: 'b',
              title: 'Other headline',
              url: '/story/b/',
              outlets: ['CNN'],
              leans: ['left'],
              counts: { left: 1, center: 0, right: 0 },
              percents: { left: 100, center: 0, right: 0 },
            },
          ],
        }),
      }
    }
    new Function('document', 'fetch', buildTopStoriesSearchScript())(document, fetch)
    expect(fetchCalls).toBe(0)

    input.value = 'BBC'
    input.listeners.input()
    expect(fetchCalls).toBe(1)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(status.textContent).toContain('1 of 2 stories match')
    expect(list.children.length).toBe(1)

    input.value = 'left'
    input.listeners.input()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(fetchCalls).toBe(1)
    expect(status.textContent).toContain('1 of 2 stories match')

    input.value = ''
    input.listeners.input()
    expect(fetchCalls).toBe(1)
    expect(list.innerHTML).toBe('<li>initial</li>')
    expect(status.textContent).toBe('Showing the 2 newest stories.')
  })

  test('home component renders the search box, all-stories links and inline script when data is missing', () => {
    const html = renderToStaticMarkup(<LatestStoryLinks />)
    expect(html).toContain('data-home-top-stories')
    expect(html).toContain('data-top-stories-search')
    expect(html).toContain('data-top-stories-list')
    expect(html).toMatch(/href="\/all-stories\/?"/)
    expect(html).toContain('data-top-stories-script')
  })
})

const SNAPSHOT_FILE = path.join(process.cwd(), 'public', 'data', 'manifest.json')

if (fs.existsSync(ALL_STORIES) && fs.existsSync(HOME) && fs.existsSync(SNAPSHOT_FILE)) {
  describe('built lighter home and all-stories pages', () => {
    const home = fs.readFileSync(HOME, 'utf8')
    const snapshotIds = (
      JSON.parse(fs.readFileSync(SNAPSHOT_FILE, 'utf8')) as { storyIds?: unknown }
    ).storyIds as string[]
    const totalStories = snapshotIds.length
    const totalPages = allStoriesPageCount(totalStories, ALL_STORIES_PER_PAGE)

    test('home HTML is under 150 KB and keeps only the top 20 with outlet split', () => {
      expect(Buffer.byteLength(home)).toBeLessThan(150 * 1024)
      const topRows = [...home.matchAll(/data-top-story(?:\s|=|>)/g)]
      expect(topRows.length).toBe(20)
      const storyLinks = new Set(
        [...home.matchAll(/href="\/story\/([^"/]+)\/?"/g)].map((m) => m[1]),
      )
      expect(storyLinks.size).toBe(20)
      expect(home).toContain('data-story-split')
      expect(home.replace(/<!-- -->/g, '')).toMatch(
        /Left \d+ · Centre \d+ · Right \d+/,
      )
      expect(home).toMatch(/href="\/all-stories\/?"/)
      for (let page = 2; page <= totalPages; page++) {
        expect(home).toMatch(new RegExp(`href="/all-stories/${page}/?"`))
      }
      expect(home).toContain('data-top-stories-search')
      expect(home).toContain('data-top-stories-script')
      expect(home).not.toMatch(/<link[^>]+href="\/top-stories\.json/)
    })

    test('all all-stories pages build and every snapshot story has a link and page', () => {
      const perPage = ALL_STORIES_PER_PAGE
      const allSlugs = new Set<string>()
      for (let page = 1; page <= totalPages; page++) {
        const file =
          page === 1
            ? ALL_STORIES
            : path.join(OUT, 'all-stories', String(page), 'index.html')
        expect(fs.existsSync(file)).toBe(true)
        const html = fs.readFileSync(file, 'utf8')
        expect(html).toContain(`data-all-stories-page="${page}"`)
        expect(html).not.toContain('self.__next_f')
        expect(html).not.toMatch(/<script[^>]+src="\/_next\/static\/[^"]+\.js/)
        const slugs = [
          ...html.matchAll(/href="\/story\/([^"/]+)\/?"/g),
        ].map((m) => m[1])
        const expectedCount = Math.min(perPage, Math.max(0, totalStories - (page - 1) * perPage))
        expect(slugs.length).toBe(expectedCount)
        for (const slug of slugs) {
          allSlugs.add(slug)
          expect(fs.existsSync(path.join(OUT, 'story', slug, 'index.html'))).toBe(true)
        }
        if (page < totalPages) {
          expect(html).toMatch(
            new RegExp(`rel="next"[^>]*href="\/all-stories(?:/${page + 1})?/?"`),
          )
        }
        if (page > 1) {
          const previous = page === 2 ? '/all-stories' : `/all-stories/${page - 1}`
          expect(html).toMatch(
            new RegExp(`rel="prev"[^>]*href="${previous}/?"`),
          )
        }
      }
      expect(allSlugs.size).toBe(totalStories)
      expect(new Set(snapshotIds)).toEqual(allSlugs)

      // The last page is linked from the page before it.
      if (totalPages > 1) {
        const beforeLast = fs.readFileSync(
          path.join(OUT, 'all-stories', String(totalPages - 1), 'index.html'),
          'utf8',
        )
        expect(beforeLast).toMatch(
          new RegExp(`rel="next"[^>]*href="\\/all-stories\\/${totalPages}\\/?"`),
        )
      }
    })

    test('search JSON is under 200 KB with 20 stories and outlet/lean details', () => {
      expect(fs.existsSync(SEARCH_JSON)).toBe(true)
      const raw = fs.readFileSync(SEARCH_JSON, 'utf8')
      expect(Buffer.byteLength(raw)).toBeLessThan(200 * 1024)
      const parsed = JSON.parse(raw) as {
        stories: {
          id: string
          title: string
          url: string
          outlets: string[]
          leans: string[]
          counts: { left: number; center: number; right: number }
        }[]
      }
      expect(parsed.stories.length).toBe(20)
      for (const story of parsed.stories) {
        expect(story.id.length).toBeGreaterThan(0)
        expect(story.title.length).toBeGreaterThan(0)
        expect(story.url).toContain(`/story/${story.id}`)
        expect(Array.isArray(story.outlets)).toBe(true)
        expect(Array.isArray(story.leans)).toBe(true)
        expect(typeof story.counts.left).toBe('number')
        expect(typeof story.counts.center).toBe('number')
        expect(typeof story.counts.right).toBe('number')
        expect(fs.existsSync(path.join(OUT, 'story', story.id, 'index.html'))).toBe(true)
      }
    })

    test('sitemap lists all all-stories pages and the service worker cache is bumped', () => {
      const sitemap = fs.readFileSync(path.join(OUT, 'sitemap.xml'), 'utf8')
      expect(sitemap).toContain('<loc>https://neutralwire.org/all-stories</loc>')
      for (let page = 2; page <= totalPages; page++) {
        expect(sitemap).toContain(
          `<loc>https://neutralwire.org/all-stories/${page}</loc>`,
        )
      }
      const storyLocs = [...sitemap.matchAll(/<loc>https:\/\/neutralwire\.org\/story\/([^<]+)<\/loc>/g)]
      expect(storyLocs.length).toBe(totalStories)
      expect(new Set(storyLocs.map((m) => m[1]))).toEqual(new Set(snapshotIds))
      for (const file of [path.join(process.cwd(), 'public', 'sw.js'), path.join(OUT, 'sw.js')]) {
        const sw = fs.readFileSync(file, 'utf8')
        expect(sw).toContain("neutralwire-shell-v33")
        expect(sw).toContain("neutralwire-api-v33")
        expect(sw).toContain("neutralwire-img-v33")
      }
    })
  })
}
