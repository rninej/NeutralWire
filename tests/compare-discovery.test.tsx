/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  buildComparePages,
  findComparePairsForStory,
  type ComparePair,
} from '../src/lib/compare-pages'
import { CompareStrip } from '../src/components/compare-strip'
import { StoryCompareLinks } from '../src/components/story-compare-links'
import { readCompareData } from '../src/lib/compare-data'
import { readStoryCompares, readStoryPage, readStoryPageIds } from '../src/lib/story-page-data'
import { STORY_PAGE_LIMIT } from '../src/lib/story-pages'

const OUTLETS = [
  { id: 'bbc', name: 'BBC News', rating: 'center', country: 'UK', homepage: 'https://www.bbc.co.uk' },
  { id: 'foxnews', name: 'Fox News', rating: 'right', country: 'US', homepage: 'https://www.foxnews.com' },
  { id: 'cnn', name: 'CNN', rating: 'left', country: 'US', homepage: 'https://www.cnn.com' },
  { id: 'theguardian', name: 'The Guardian', rating: 'left', country: 'UK', homepage: 'https://www.theguardian.com' },
]

function story(id: string, outlets: { id: string; name: string }[]) {
  return { id, title: `Story ${id}`, latestSeen: 1000, outlets }
}

const STORIES = [
  ...Array.from({ length: 5 }, (_, i) =>
    story(`sf${i}`, [
      { id: 'bbc', name: 'BBC News' },
      { id: 'foxnews', name: 'Fox News' },
    ]),
  ),
  ...Array.from({ length: 4 }, (_, i) =>
    story(`sg${i}`, [
      { id: 'bbc', name: 'BBC News' },
      { id: 'theguardian', name: 'The Guardian' },
    ]),
  ),
  ...Array.from({ length: 3 }, (_, i) =>
    story(`sc${i}`, [
      { id: 'bbc', name: 'BBC News' },
      { id: 'cnn', name: 'CNN' },
    ]),
  ),
  ...Array.from({ length: 2 }, (_, i) =>
    story(`sn${i}`, [
      { id: 'foxnews', name: 'Fox News' },
      { id: 'cnn', name: 'CNN' },
    ]),
  ),
  story('single', [{ id: 'cnn', name: 'CNN' }]),
]

const DATASET = buildComparePages(OUTLETS, STORIES, { threshold: 2, cap: 10 })

describe('compare discovery on home and story pages', () => {
  test('home strip shows the top 6 pairs with names, counts and an all-comparisons link', () => {
    const pairs: ComparePair[] = Array.from({ length: 9 }, (_, i) => ({
      ...DATASET.pairs[0],
      key: `pair-${i}`,
      a: { ...DATASET.pairs[0].a, name: `Outlet A${i}` },
      b: { ...DATASET.pairs[0].b, name: `Outlet B${i}` },
      sharedCount: 50 - i,
    }))
    const html = renderToStaticMarkup(<CompareStrip pairs={pairs} />)
    expect(html).toContain('data-home-compare-strip')
    expect((html.match(/data-home-compare-pair=/g) ?? []).length).toBe(6)
    expect(html).toContain('Outlet A0 vs Outlet B0')
    expect(html).toContain('50 shared stories')
    expect(html).toContain('Outlet A5 vs Outlet B5')
    expect(html).not.toContain('Outlet A6 vs Outlet B6')
    expect(html).toContain('href="/compare/pair-0"')
    expect(html).toContain('href="/compare"')
    expect(html).not.toContain('<script')
  })

  test('home strip renders nothing when no pair exists', () => {
    expect(renderToStaticMarkup(<CompareStrip pairs={[]} />)).toBe('')
  })

  test('story pairs come only from outlets in the story group and cap at 3', () => {
    const articles = [
      { sourceId: 'bbc', sourceName: 'BBC News' },
      { sourceId: 'foxnews', sourceName: 'Fox News' },
      { sourceId: 'cnn', sourceName: 'CNN' },
    ]
    const all = findComparePairsForStory(DATASET, articles, 3)
    expect(all.map((pair) => [pair.key, pair.sharedCount])).toEqual([
      ['bbc-news-vs-fox-news', 5],
      ['bbc-news-vs-cnn', 3],
      ['cnn-vs-fox-news', 2],
    ])
    expect(findComparePairsForStory(DATASET, articles, 2).map((p) => p.key)).toEqual([
      'bbc-news-vs-fox-news',
      'bbc-news-vs-cnn',
    ])
    // Matching by source name also works.
    expect(
      findComparePairsForStory(
        DATASET,
        [{ sourceName: 'The Guardian' }, { sourceName: 'BBC News' }],
        3,
      ).map((p) => p.key),
    ).toEqual(['bbc-news-vs-the-guardian'])
    // No pair when only one matching outlet or no outlets match.
    expect(findComparePairsForStory(DATASET, [articles[0]], 3)).toEqual([])
    expect(
      findComparePairsForStory(DATASET, [{ sourceId: 'unknown', sourceName: 'Unknown' }], 3),
    ).toEqual([])
  })

  test('story block renders up to 3 links and skips when no pair exists', () => {
    const pairs = findComparePairsForStory(
      DATASET,
      [
        { sourceId: 'bbc', sourceName: 'BBC News' },
        { sourceId: 'foxnews', sourceName: 'Fox News' },
        { sourceId: 'cnn', sourceName: 'CNN' },
      ],
      3,
    )
    const html = renderToStaticMarkup(<StoryCompareLinks pairs={pairs} />)
    expect(html).toContain('How other outlets covered this')
    expect((html.match(/data-story-compare=/g) ?? []).length).toBe(3)
    expect(html).toContain('href="/compare/bbc-news-vs-fox-news"')
    expect(html).toContain('BBC News vs Fox News coverage')
    expect(html).toContain('5 shared stories')
    expect(html).not.toContain('<script')
    expect(renderToStaticMarkup(<StoryCompareLinks pairs={[]} />)).toBe('')
  })

  test('refresh IndexNow step adds built compare URLs', () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), 'scripts', 'indexnow-refresh.mjs'),
      'utf8',
    )
    expect(source).toContain("path.join(ROOT, 'out', 'compare')")
    expect(source).toContain('${ORIGIN}/compare/${encodeURIComponent(entry.name)}')
    expect(source).toContain('${ORIGIN}/compare`')
  })
})

const OPEN_DATA = path.join(process.cwd(), 'public', 'data', 'open-data.json')
const STORY_COMPARES = path.join(process.cwd(), 'public', 'data', 'story-compares.json')
const OUT = path.join(process.cwd(), 'out')
const BUILT_HOME = path.join(OUT, 'index.html')

if (fs.existsSync(OPEN_DATA) && fs.existsSync(STORY_COMPARES)) {
  test('generated story compare links match the compare dataset for built stories', () => {
    const dataset = readCompareData()
    const ids = readStoryPageIds().slice(0, STORY_PAGE_LIMIT)
    let withPairs = 0
    for (const id of ids) {
      const topic = readStoryPage(id)?.topic
      const expected = findComparePairsForStory(dataset, topic?.articles ?? [], 3).map((pair) => ({
        key: pair.key,
        a: { name: pair.a.name },
        b: { name: pair.b.name },
        sharedCount: pair.sharedCount,
      }))
      const actual = readStoryCompares(id)
      expect(actual).toEqual(expected)
      if (actual.length > 0) withPairs += 1
    }
    expect(withPairs).toBeGreaterThan(0)
    console.log(`[compare-discovery] ${withPairs} of ${ids.length} story pages have matching compare links`)
  })
}

if (fs.existsSync(OPEN_DATA) && fs.existsSync(BUILT_HOME)) {
  describe('built compare discovery links', () => {
    test('home HTML has the top 6 strip, plain links and site nav', () => {
      const dataset = readCompareData()
      const home = fs.readFileSync(BUILT_HOME, 'utf8')
      expect(home).toContain('data-home-compare-strip')
      expect(home).toContain('data-home-compare-all')
      expect((home.match(/data-home-compare-pair=/g) ?? []).length).toBe(6)
      for (const pair of dataset.pairs.slice(0, 6)) {
        expect(home).toContain(`href="/compare/${pair.key}"`)
      }
      const strip = home.slice(
        home.indexOf('data-home-compare-strip'),
        home.indexOf('</section>', home.indexOf('data-home-compare-strip')),
      )
      expect(strip).not.toContain('<script')
      expect(home).toContain('data-site-nav')
      expect(home).toContain('href="/compare"')
      expect(home).toContain('href="/media-bias-chart"')
    })

    test('built story pages show the compare block only when a pair exists', () => {
      const storyDir = path.join(OUT, 'story')
      if (!fs.existsSync(storyDir)) return
      const pages = fs
        .readdirSync(storyDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => path.join(storyDir, entry.name, 'index.html'))
        .filter((file) => fs.existsSync(file))
      let withBlock = 0
      for (const file of pages) {
        const html = fs.readFileSync(file, 'utf8')
        if (!html.includes('data-story-compares')) continue
        withBlock += 1
        expect(html).toContain('How other outlets covered this')
        const block = html.slice(
          html.indexOf('data-story-compares'),
          html.indexOf('</section>', html.indexOf('data-story-compares')),
        )
        const links = block.match(/data-story-compare=/g) ?? []
        expect(links.length).toBeGreaterThan(0)
        expect(links.length).toBeLessThanOrEqual(3)
        expect(block).toContain('href="/compare/')
        expect(html).not.toContain('self.__next_f')
        expect(html).toContain('href="/compare"')
      }
      expect(withBlock).toBeGreaterThan(0)
      console.log(`[compare-discovery] ${withBlock} of ${pages.length} built story pages have compare links`)
    })
  })
}
