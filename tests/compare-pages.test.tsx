/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  buildComparePages,
  COMPARE_PAIR_THRESHOLD,
  COMPARE_SNAPSHOT_STORY_LIMIT,
} from '../src/lib/compare-pages'
import { readCompareData } from '../src/lib/compare-data'
import ComparePairPage, {
  ComparePairView,
  buildComparePageMetadata,
  generateMetadata,
  generateStaticParams,
} from '../src/app/compare/[pair]/page'
import CompareIndexPage, {
  CompareIndexView,
  metadata as compareIndexMetadata,
} from '../src/app/compare/page'
import { OutletPageView } from '../src/app/outlet/[slug]/page'
import { buildOutletPageData } from '../src/lib/outlet-pages'
import { buildSitemapEntries } from '../src/lib/sitemap-entries'
import { buildNewsSitemapXml } from '../src/lib/news-sitemap'
import { readStaticJson, readStaticStory, readStoryIndex } from '../src/lib/static-data'
import { selectNewestStoryPages } from '../src/lib/story-pages'
import { isStaticContentPage, stripNextRuntime } from '../scripts/static-page-transform.mjs'

const OUTLETS = [
  { id: 'bbc', name: 'BBC News', rating: 'center', country: 'UK', homepage: 'https://www.bbc.co.uk' },
  { id: 'foxnews', name: 'Fox News', rating: 'right', country: 'US', homepage: 'https://www.foxnews.com' },
  { id: 'theguardian', name: 'The Guardian', rating: 'left', country: 'UK', homepage: 'https://www.theguardian.com' },
  { id: 'cnn', name: 'CNN', rating: 'left', country: 'US', homepage: 'https://www.cnn.com' },
]

function sharedStory(i: number, outlets: { id: string; name: string; headline: string }[]) {
  return {
    id: `shared-${i}`,
    title: `Shared story ${i}`,
    latestSeen: 1000 + i,
    outlets,
  }
}

const STORIES = [
  ...Array.from({ length: 12 }, (_, i) =>
    sharedStory(i, [
      { id: 'bbc', name: 'BBC News', headline: `BBC headline ${i}` },
      { id: 'foxnews', name: 'Fox News', headline: `Fox headline ${i}` },
    ]),
  ),
  sharedStory(20, [
    { id: 'bbc', name: 'BBC News', headline: 'BBC Guardian story' },
    { id: 'theguardian', name: 'The Guardian', headline: 'Guardian story' },
  ]),
  sharedStory(21, [
    { id: 'bbc', name: 'BBC News', headline: 'BBC CNN story' },
    { id: 'cnn', name: 'CNN', headline: 'CNN story' },
  ]),
  // Same story id twice must count once.
  sharedStory(11, [
    { id: 'bbc', name: 'BBC News', headline: 'Duplicate must be ignored' },
    { id: 'foxnews', name: 'Fox News', headline: 'Duplicate must be ignored' },
  ]),
  // Single-outlet stories count in the snapshot total, not in any pair.
  { id: 'only-bbc', title: 'BBC only', latestSeen: 5000, outlets: [{ id: 'bbc', name: 'BBC News', headline: 'Only BBC' }] },
  { id: 'only-cnn', title: 'CNN only', latestSeen: 5001, outlets: [{ name: 'CNN', headline: 'Only CNN' }] },
  // Invalid stories are ignored.
  { id: '', title: 'No id', latestSeen: 1, outlets: [] },
  { id: 'bad id', title: 'Bad id', latestSeen: 1, outlets: [] },
]

describe('compare page builder', () => {
  test('picks pairs from shared story counts above the threshold and never emits zero pairs', () => {
    const dataset = buildComparePages(OUTLETS, STORIES, { threshold: 3, cap: 10 })
    expect(dataset.snapshotStoryCount).toBe(16)
    expect(dataset.pairs.map((pair) => [pair.key, pair.sharedCount])).toEqual([
      ['bbc-news-vs-fox-news', 12],
    ])
    expect(dataset.totalPairsAboveThreshold).toBe(1)
    expect(dataset.pages.length).toBe(1)
    expect(dataset.pairsByOutletId.get('bbc')?.map((p) => p.key)).toEqual(['bbc-news-vs-fox-news'])
    expect(dataset.pairsByOutletId.get('foxnews')?.map((p) => p.key)).toEqual(['bbc-news-vs-fox-news'])
    expect(dataset.pairsByOutletId.get('cnn')).toBeUndefined()
    expect(dataset.pairs.some((pair) => pair.a.id === 'cnn' || pair.b.id === 'cnn')).toBe(false)
    expect(dataset.pairs.every((pair) => pair.sharedCount >= 3 && pair.sharedCount > 0)).toBe(true)
  })

  test('sorts by shared count and applies the cap while reporting the total above threshold', () => {
    const dataset = buildComparePages(OUTLETS, STORIES, { threshold: 1, cap: 2 })
    expect(dataset.totalPairsAboveThreshold).toBe(3)
    expect(dataset.pairs.length).toBe(2)
    expect(dataset.pairs[0].key).toBe('bbc-news-vs-fox-news')
    expect(dataset.pairs[0].sharedCount).toBe(12)
    expect(dataset.pages.length).toBe(2)
  })

  test('keeps up to 10 newest shared stories with each outlet headline and outlet details', () => {
    const dataset = buildComparePages(OUTLETS, STORIES, { threshold: 3, cap: 10 })
    const page = dataset.pageByKey.get('bbc-news-vs-fox-news')!
    expect(page.a).toMatchObject({
      name: 'BBC News',
      slug: 'bbc-news',
      label: 'Centre',
      country: 'UK',
    })
    expect(page.b).toMatchObject({
      name: 'Fox News',
      slug: 'fox-news',
      label: 'Right',
      country: 'US',
    })
    expect(page.sharedCount).toBe(12)
    expect(page.stories.length).toBe(10)
    expect(page.stories[0]).toMatchObject({
      id: 'shared-11',
      title: 'Shared story 11',
      headlineA: 'BBC headline 11',
      headlineB: 'Fox headline 11',
    })
    expect(page.stories.at(-1)?.id).toBe('shared-2')
    expect(page.snapshotStoryCount).toBe(16)
    expect(page.threshold).toBe(3)
  })
})

describe('/compare views and metadata', () => {
  const dataset = buildComparePages(OUTLETS, STORIES, { threshold: 3, cap: 10 })
  const page = dataset.pageByKey.get('bbc-news-vs-fox-news')!

  test('pair view shows both outlets, counts, headlines, story links and the method line', () => {
    const html = renderToStaticMarkup(<ComparePairView page={page} />)
    expect(html).toContain('BBC News vs Fox News coverage')
    expect(html).toContain('Lean:')
    expect(html).toContain('Centre')
    expect(html).toContain('Right')
    expect(html).toContain('Country:')
    expect(html).toContain('UK')
    expect(html).toContain('US')
    expect(html).toContain('data-shared-count')
    expect(html).toContain('>12<')
    expect(html).toContain('BBC headline 11')
    expect(html).toContain('Fox headline 11')
    expect(html).toContain('href="/story/shared-11"')
    expect(html).toContain('href="/outlet/bbc-news"')
    expect(html).toContain('href="/outlet/fox-news"')
    expect(html).toContain('href="/compare"')
    expect(html).toContain('href="/media-bias-chart"')
    expect(html).toContain(
      'This compares the snapshot of the last 16 stories. It is not a rating of either outlet.',
    )
    expect(html).toContain('application/ld+json')
    expect(html).toContain('"@type":"WebPage"')
    expect(html).toContain('"@type":"ItemList"')
    expect(html).toContain('https://neutralwire.org/compare/bbc-news-vs-fox-news')
  })

  test('pair title and description target "BBC News vs Fox News coverage"', () => {
    const meta = buildComparePageMetadata(page)
    expect(meta.title).toContain('BBC News vs Fox News coverage')
    expect(meta.title).toContain('12 shared stories')
    expect(meta.description).toContain('BBC News and Fox News coverage')
    expect(meta.description).toContain('12 of the same stories')
    expect(meta.canonical).toBe('/compare/bbc-news-vs-fox-news')
  })

  test('index view lists the chosen pairs and links to each page and outlet', () => {
    const html = renderToStaticMarkup(<CompareIndexView dataset={dataset} />)
    expect(html).toContain('Compare two news outlets')
    expect(html).toContain('href="/compare/bbc-news-vs-fox-news"')
    expect(html).toContain('BBC News vs Fox News coverage')
    expect(html).toContain('12 shared stories')
    expect(html).toContain('href="/outlet/bbc-news"')
    expect(html).toContain('href="/outlet/fox-news"')
    expect((html.match(/data-compare-pair-row=/g) ?? []).length).toBe(1)
    expect(html).toContain(
      'This compares the snapshot of the last 16 stories. It is not a rating of either outlet.',
    )
    expect(html).toContain('application/ld+json')
    expect(compareIndexMetadata.alternates?.canonical).toBe('/compare')
  })

  test('outlet page links to each compare page for both outlets', () => {
    const bbcData = buildOutletPageData(OUTLETS, STORIES, 'bbc-news')!
    const foxData = buildOutletPageData(OUTLETS, STORIES, 'fox-news')!
    const bbcHtml = renderToStaticMarkup(
      <OutletPageView data={bbcData} comparePairs={[dataset.pairs[0]]} />,
    )
    const foxHtml = renderToStaticMarkup(
      <OutletPageView data={foxData} comparePairs={[dataset.pairs[0]]} />,
    )
    expect(bbcHtml).toContain('href="/compare/bbc-news-vs-fox-news"')
    expect(bbcHtml).toContain('BBC News vs Fox News coverage')
    expect(foxHtml).toContain('href="/compare/bbc-news-vs-fox-news"')
    expect(foxHtml).toContain('BBC News vs Fox News coverage')
  })

  test('sitemap lists the compare index and pairs, and news sitemap stays clean', () => {
    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: [],
      stories: [],
      comparePairs: [
        'bbc-news-vs-fox-news',
        'bbc-news-vs-fox-news',
        'not-a-pair',
        { key: 'cnn-vs-fox-news' },
      ],
    })
    const compareUrls = entries
      .map((entry) => entry.url)
      .filter(
        (url) =>
          url === 'https://neutralwire.org/compare' ||
          url.startsWith('https://neutralwire.org/compare/'),
      )
    expect(compareUrls).toEqual([
      'https://neutralwire.org/compare',
      'https://neutralwire.org/compare/bbc-news-vs-fox-news',
      'https://neutralwire.org/compare/cnn-vs-fox-news',
    ])
    const news = buildNewsSitemapXml(
      [{ id: 's1', title: 'Story', latestSeen: Date.now(), outlets: ['BBC News'] }],
      Date.now(),
      'https://neutralwire.org',
    )
    expect(news.xml).not.toContain('/compare')
  })

  test('compare pages are stripped of Next client runtime, JSON-LD survives', () => {
    expect(isStaticContentPage('compare/index.html')).toBe(true)
    expect(isStaticContentPage('compare/bbc-news-vs-fox-news/index.html')).toBe(true)
    expect(isStaticContentPage('compare/bbc/news.html')).toBe(false)
    const stripped = stripNextRuntime(
      '<script src="/_next/static/chunks/app.js"></script>' +
        '<script>self.__next_f.push([1,"x"])</script>' +
        '<script type="application/ld+json">{"a":1}</script><p>ok</p>',
    )
    expect(stripped).not.toContain('_next/static')
    expect(stripped).not.toContain('self.__next_f')
    expect(stripped).toContain('application/ld+json')
    expect(stripped).toContain('<p>ok</p>')
  })
})

const OPEN_DATA = path.join(process.cwd(), 'public', 'data', 'open-data.json')
const OUT = path.join(process.cwd(), 'out')
const BUILT_COMPARE = path.join(OUT, 'compare', 'index.html')

if (fs.existsSync(OPEN_DATA)) {
  describe('actual snapshot sample pair', () => {
    test('BBC News vs Fox News count matches the raw snapshot stories', () => {
      const dataset = readCompareData()
      expect(dataset.snapshotStoryCount).toBe(COMPARE_SNAPSHOT_STORY_LIMIT)
      expect(dataset.threshold).toBe(COMPARE_PAIR_THRESHOLD)
      expect(dataset.threshold).toBe(10)
      expect(dataset.cap).toBe(200)
      expect(dataset.pairs.length).toBeLessThanOrEqual(200)
      expect(dataset.pairs.length).toBe(
        Math.min(dataset.totalPairsAboveThreshold, dataset.cap),
      )
      expect(dataset.pairs.length).toBeGreaterThan(0)
      for (const pair of dataset.pairs) {
        expect(pair.sharedCount).toBeGreaterThanOrEqual(dataset.threshold)
        expect(pair.sharedCount).toBeGreaterThan(0)
        expect(pair.a.slug).not.toBe(pair.b.slug)
      }

      const openData = readStaticJson<{
        stories?: { id?: string; outlets?: { id?: string }[] }[]
      }>('open-data.json')
      const builtIds = new Set(
        selectNewestStoryPages(readStoryIndex(), COMPARE_SNAPSHOT_STORY_LIMIT).map(
          (story) => story.id,
        ),
      )
      const page = dataset.pageByKey.get('bbc-news-vs-fox-news') ?? dataset.pages[0]
      expect(page).toBeDefined()
      const expectedFor = (aId: string, bId: string) => {
        let count = 0
        for (const story of openData?.stories ?? []) {
          if (!story?.id || !builtIds.has(story.id)) continue
          const ids = new Set((story.outlets ?? []).map((outlet) => outlet?.id).filter(Boolean))
          if (ids.has(aId) && ids.has(bId)) count += 1
        }
        return count
      }
      const expected = expectedFor(page!.a.id, page!.b.id)
      expect(expected).toBeGreaterThanOrEqual(dataset.threshold)
      expect(page!.sharedCount).toBe(expected)
      expect(page!.stories.length).toBeGreaterThan(0)
      expect(page!.stories.length).toBeLessThanOrEqual(10)

      if (page!.key === 'bbc-news-vs-fox-news') {
        expect(page!.a).toMatchObject({ name: 'BBC News', label: 'Centre', country: 'UK' })
        expect(page!.b).toMatchObject({ name: 'Fox News', label: 'Right', country: 'US' })
      }

      const first = page!.stories[0]
      const story = readStaticStory(first.id)!
      const articles = story.topic.articles as unknown as {
        sourceId?: string
        sourceName?: string
        title?: string
      }[]
      const articleFor = (id: string, name: string) =>
        articles.find((article) => article.sourceId === id || article.sourceName === name)
      expect(first.headlineA).toBe(String(articleFor(page!.a.id, page!.a.name)?.title ?? '').trim())
      expect(first.headlineB).toBe(String(articleFor(page!.b.id, page!.b.name)?.title ?? '').trim())

      const html = renderToStaticMarkup(<ComparePairView page={page!} />)
      expect(html).toContain(`>${expected}<`)
      expect(html).toContain(
        `This compares the snapshot of the last ${dataset.snapshotStoryCount} stories. It is not a rating of either outlet.`,
      )
    })

    test('static params and metadata cover the chosen pairs', async () => {
      const dataset = readCompareData()
      const sample = dataset.pageByKey.get('bbc-news-vs-fox-news') ?? dataset.pages[0]
      expect(sample).toBeDefined()
      const params = generateStaticParams()
      expect(params.length).toBe(dataset.pairs.length)
      expect(params.some((param) => param.pair === sample!.key)).toBe(true)
      expect(typeof ComparePairPage).toBe('function')
      expect(typeof CompareIndexPage).toBe('function')

      const meta = await generateMetadata({
        params: Promise.resolve({ pair: sample!.key }),
      })
      expect(String(meta.title)).toContain(`${sample!.a.name} vs ${sample!.b.name} coverage`)
      expect(String(meta.title)).toContain('shared stories')
      expect(String(meta.description)).toContain(
        `${sample!.a.name} and ${sample!.b.name} coverage`,
      )
      expect(meta.alternates?.canonical).toBe(`/compare/${sample!.key}`)
      expect(await generateMetadata({ params: Promise.resolve({ pair: 'missing-pair' }) })).toEqual({})

      const indexHtml = renderToStaticMarkup(<CompareIndexPage />)
      expect((indexHtml.match(/data-compare-pair-row=/g) ?? []).length).toBe(
        dataset.pairs.length,
      )
      expect(indexHtml).toContain(`href="/compare/${sample!.key}"`)
    })
  })
}

if (fs.existsSync(BUILT_COMPARE)) {
  describe('built compare pages', () => {
    test('pairs, outlet links, sitemap and no client runtime are all present', () => {
      const dataset = readCompareData()
      const samplePair = dataset.pageByKey.get('bbc-news-vs-fox-news') ?? dataset.pages[0]
      expect(samplePair).toBeDefined()
      const indexHtml = fs.readFileSync(BUILT_COMPARE, 'utf8')
      expect(indexHtml).not.toContain('self.__next_f')
      expect(indexHtml).not.toMatch(/<script[^>]+src="\/_next\/static\/[^"]+\.js/)
      expect(indexHtml).toContain('data-compare-pair-row=')
      expect(indexHtml).toContain(`href="/compare/${samplePair!.key}"`)

      const pairDirs = fs
        .readdirSync(path.join(OUT, 'compare'), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
      expect(pairDirs.length).toBe(dataset.pairs.length)
      for (const pair of dataset.pairs) {
        const file = path.join(OUT, 'compare', pair.key, 'index.html')
        expect(fs.existsSync(file)).toBe(true)
        const html = fs.readFileSync(file, 'utf8')
        expect(html).not.toContain('self.__next_f')
        expect(html).not.toMatch(/<script[^>]+src="\/_next\/static\/[^"]+\.js/)
        expect(html).toContain('rel="canonical"')
        expect(html).toContain('application/ld+json')
        expect(html).toContain('data-shared-count')
        expect(html).toContain('It is not a rating of either outlet.')
      }

      const sample = fs.readFileSync(
        path.join(OUT, 'compare', samplePair!.key, 'index.html'),
        'utf8',
      )
      expect(sample).toContain(`href="/outlet/${samplePair!.a.slug}"`)
      expect(sample).toContain(`href="/outlet/${samplePair!.b.slug}"`)
      expect(sample).toContain('href="/story/')
      expect(sample).toContain(`${samplePair!.a.name} vs ${samplePair!.b.name} coverage`)

      for (const outlet of [samplePair!.a, samplePair!.b]) {
        const outletHtml = fs.readFileSync(
          path.join(OUT, 'outlet', outlet.slug, 'index.html'),
          'utf8',
        )
        const topPairs = (dataset.pairsByOutletId.get(outlet.id) ?? []).slice(0, 5)
        expect(topPairs.length).toBeGreaterThan(0)
        for (const pair of topPairs) {
          expect(outletHtml).toMatch(new RegExp(`href="/compare/${pair.key}/?"`))
        }
      }

      const chartHtml = fs.readFileSync(
        path.join(OUT, 'media-bias-chart', 'index.html'),
        'utf8',
      )
      expect(chartHtml).toContain('href="/compare"')

      const sitemap = fs.readFileSync(path.join(OUT, 'sitemap.xml'), 'utf8')
      expect(sitemap).toContain('<loc>https://neutralwire.org/compare</loc>')
      expect(sitemap).toContain(
        `<loc>https://neutralwire.org/compare/${samplePair!.key}</loc>`,
      )
      const newsSitemap = fs.readFileSync(path.join(OUT, 'news-sitemap.xml'), 'utf8')
      expect(newsSitemap).not.toContain('/compare')
    })
  })
}
