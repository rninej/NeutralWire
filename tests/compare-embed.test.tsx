/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  buildComparePages,
  type ComparePageData,
} from '../src/lib/compare-pages'
import {
  COMPARE_EMBED_HEIGHT,
  COMPARE_EMBED_STORY_LIMIT,
  COMPARE_EMBED_WIDTH,
  buildCompareEmbedSnippet,
  isValidComparePairKey,
  renderCompareEmbed,
} from '../src/lib/compare-embed'
import { readCompareData } from '../src/lib/compare-data'
import ComparePairPage, {
  ComparePairView,
  generateStaticParams as compareStaticParams,
} from '../src/app/compare/[pair]/page'
import CompareIndexPage, {
  CompareIndexView,
} from '../src/app/compare/page'
import EmbedDocsPage, {
  EmbedDocsView,
} from '../src/app/embed/docs/page'
import { buildEmbedDocs } from '../src/lib/embed-docs'
import { buildSitemapEntries } from '../src/lib/sitemap-entries'

const OUTLETS = [
  { id: 'bbc', name: 'BBC News', rating: 'center', country: 'UK', homepage: 'https://www.bbc.co.uk' },
  { id: 'foxnews', name: 'Fox News', rating: 'right', country: 'US', homepage: 'https://www.foxnews.com' },
]

function sharedStory(i: number, headlineA: string, headlineB: string) {
  return {
    id: `shared-${i}`,
    title: `Shared story ${i}`,
    latestSeen: 1000 + i,
    outlets: [
      { id: 'bbc', name: 'BBC News', headline: headlineA },
      { id: 'foxnews', name: 'Fox News', headline: headlineB },
    ],
  }
}

const STORIES = [
  ...Array.from({ length: 4 }, (_, i) =>
    sharedStory(i, `BBC headline ${i}`, `Fox headline ${i}`),
  ),
  sharedStory(4, 'BBC <script> headline', 'Fox & "quoted" headline'),
]

function samplePage(): ComparePageData {
  const dataset = buildComparePages(OUTLETS, STORIES, { threshold: 3, cap: 10 })
  return dataset.pageByKey.get('bbc-news-vs-fox-news')!
}

describe('compare embed builder', () => {
  test('builds a 400x320 iframe snippet for a valid pair and rejects bad keys', () => {
    const page = samplePage()
    const snippet = buildCompareEmbedSnippet(page)
    expect(COMPARE_EMBED_WIDTH).toBe(400)
    expect(COMPARE_EMBED_HEIGHT).toBe(320)
    expect(snippet).toContain('https://neutralwire.org/embed/compare/bbc-news-vs-fox-news')
    expect(snippet).toContain('width="400"')
    expect(snippet).toContain('height="320"')
    expect(snippet).toContain('title="BBC News vs Fox News coverage — NeutralWire"')
    expect(snippet).toContain('style="border:0;max-width:100%"')
    expect(snippet).not.toContain('<script')
    expect(buildCompareEmbedSnippet({ key: 'bad key', a: { name: 'A' }, b: { name: 'B' } })).toBe('')
    expect(isValidComparePairKey('bbc-news-vs-fox-news')).toBe(true)
    expect(isValidComparePairKey('not-a-pair')).toBe(false)
    expect(isValidComparePairKey('BBC News vs Fox News')).toBe(false)
  })

  test('renders names, leans, count, up to 3 headline pairs, method and Data link without scripts', () => {
    const page = samplePage()
    const html = renderCompareEmbed(page)
    expect(html).toContain('BBC News')
    expect(html).toContain('Fox News')
    expect(html).toContain('Centre')
    expect(html).toContain('Right')
    expect(html).toContain('data-shared-count="5"')
    expect(html).toContain('<strong>5</strong> shared stories')
    expect(html).toContain('data-embed-story="shared-4"')
    expect(html).toContain('data-embed-story="shared-3"')
    expect(html).toContain('data-embed-story="shared-2"')
    expect((html.match(/class="nwc-story"/g) ?? []).length).toBe(COMPARE_EMBED_STORY_LIMIT)
    expect(html).not.toContain('data-embed-story="shared-1"')
    expect(html).toContain('&lt;script&gt;')
    expect(html).not.toContain('<script')
    expect(html).toContain('Fox &amp; &quot;quoted&quot; headline')
    expect(html).toContain('Method: both outlets covered these stories')
    expect(html).toContain('This is not a rating of either outlet.')
    expect(html).toContain('href="https://neutralwire.org/compare/bbc-news-vs-fox-news"')
    expect(html).toContain('Data: neutralwire.org')
    expect(html).toContain('rel="noopener"')
    expect(html).toContain('target="_top"')
    expect(html).toContain('name="viewport"')
    expect(html).toContain('rel="canonical"')
    expect(html).not.toContain('goatcounter')
    expect(html).not.toContain('document.cookie')
    expect(html).not.toContain('http://')
    expect(html).not.toContain('onclick=')
  })
})

describe('compare pages and docs promote the embed', () => {
  const page = samplePage()
  const dataset = buildComparePages(OUTLETS, STORIES, { threshold: 3, cap: 10 })
  const snippet = buildCompareEmbedSnippet(page)

  test('pair page has Put this on your site, selectable snippet and docs link', () => {
    const html = renderToStaticMarkup(<ComparePairView page={page} />)
    expect(html).toContain('data-compare-embed-promo')
    expect(html).toContain('Put this on your site')
    expect(html).toContain('data-compare-embed-snippet="bbc-news-vs-fox-news"')
    expect(html.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')).toContain(
      snippet,
    )
    expect(html).toContain('href="/embed/docs"')
    expect(html).toContain('Embed docs')
    expect(html).toContain('no tracking')
    expect(html).not.toContain('<script src=')
  })

  test('compare index has Put this on your site and a snippet for the first pair', () => {
    const html = renderToStaticMarkup(<CompareIndexView dataset={dataset} />)
    expect(html).toContain('data-compare-index-embed')
    expect(html).toContain('Put this on your site')
    expect(html).toContain('data-compare-embed-snippet="bbc-news-vs-fox-news"')
    expect(html.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')).toContain(
      snippet,
    )
    expect(html).toContain('href="/embed/docs"')
  })

  test('embed docs has a compare section with example snippet and no-cookie wording', () => {
    const docs = buildEmbedDocs(['a15i1dg8'])
    const docsHtml = renderToStaticMarkup(<EmbedDocsView docs={docs} />)
    expect(docsHtml).toContain('data-docs-section="compare"')
    expect(docsHtml).toContain('id="compare-embed"')
    expect(docsHtml).toContain('Embed a compare block')
    expect(docsHtml).toContain('It costs nothing and sets no cookies.')
    expect(docsHtml).toContain('data-example-snippet="compare"')
    expect(docsHtml).toContain('data-example-compare-key="bbc-news-vs-fox-news"')
    expect(docsHtml.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')).toContain(
      'https://neutralwire.org/embed/compare/bbc-news-vs-fox-news',
    )
    const pageHtml = renderToStaticMarkup(<EmbedDocsPage />)
    expect(pageHtml).toContain('data-docs-section="compare"')
    expect(pageHtml).toContain('data-example-snippet="compare"')
    const key = pageHtml.match(/data-example-compare-key="([^"]+)"/)?.[1]
    expect(key).toBeTruthy()
    expect(pageHtml).toContain(`/compare/${key}`)
  })

  test('sitemap lists embed compare URLs only for valid built pairs', () => {
    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: [],
      stories: [],
      compareEmbedPairs: [
        'bbc-news-vs-fox-news',
        'bbc-news-vs-fox-news',
        'bad key',
        { key: 'cnn-vs-fox-news' },
      ],
    })
    const embedUrls = entries
      .map((entry) => entry.url)
      .filter((url) => url.includes('/embed/compare/'))
    expect(embedUrls).toEqual([
      'https://neutralwire.org/embed/compare/bbc-news-vs-fox-news',
      'https://neutralwire.org/embed/compare/cnn-vs-fox-news',
    ])
    const entry = entries.find((item) => item.url.endsWith('/embed/compare/bbc-news-vs-fox-news'))
    expect(entry?.priority).toBe(0.4)
  })
})

const OUT = path.join(process.cwd(), 'out')
const COMPARE_DATA_FILE = path.join(process.cwd(), 'public', 'data', 'story-compares.json')

if (fs.existsSync(path.join(OUT, 'compare', 'index.html')) && fs.existsSync(COMPARE_DATA_FILE)) {
  describe('built compare embeds', () => {
    const dataset = readCompareData()
    const sample = dataset.pages[0]
    const embedDir = path.join(OUT, 'embed', 'compare')

    test('one embed exists for every compare pair and has the contract', () => {
      expect(sample).toBeDefined()
      expect(dataset.pairs.length).toBeGreaterThan(0)
      for (const pair of dataset.pairs) {
        const file = path.join(embedDir, `${pair.key}.html`)
        expect(fs.existsSync(file)).toBe(true)
        const html = fs.readFileSync(file, 'utf8')
        expect(html).toContain(pair.a.name)
        expect(html).toContain(pair.b.name)
        expect(html).toContain(`data-shared-count="${pair.sharedCount}"`)
        expect(html).toContain(pair.a.label)
        expect(html).toContain(pair.b.label)
        expect(html).toContain('Method: both outlets covered these stories')
        expect(html).toContain(`href="https://neutralwire.org/compare/${pair.key}"`)
        expect(html).toContain('Data: neutralwire.org')
        expect(html).not.toContain('<script')
        expect(html).not.toContain('goatcounter')
        expect(html).not.toContain('document.cookie')
        expect((html.match(/class="nwc-story"/g) ?? []).length).toBeLessThanOrEqual(3)
      }
    })

    test('pair page snippet matches a built embed URL and the index has a matching snippet', () => {
      const pairFile = path.join(OUT, 'compare', sample.key, 'index.html')
      const pairHtml = fs.readFileSync(pairFile, 'utf8')
      const pairDecoded = pairHtml
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#x27;/g, "'")
        .replace(/&amp;/g, '&')
      expect(pairHtml).toContain('data-compare-embed-promo')
      expect(pairHtml).toContain('Put this on your site')
      expect(pairDecoded).toContain(`https://neutralwire.org/embed/compare/${sample.key}`)
      expect(pairDecoded).toContain('height="320"')
      expect(pairDecoded).toContain('width="400"')
      expect(pairHtml).toContain('href="/embed/docs"')
      expect(fs.existsSync(path.join(embedDir, `${sample.key}.html`))).toBe(true)

      const indexHtml = fs.readFileSync(path.join(OUT, 'compare', 'index.html'), 'utf8')
      expect(indexHtml).toContain('data-compare-embed-promo')
      expect(indexHtml).toContain(`https://neutralwire.org/embed/compare/${sample.key}`)
    })

    test('built docs explain compare embeds and the example URL exists', () => {
      const docsHtml = fs.readFileSync(path.join(OUT, 'embed', 'docs', 'index.html'), 'utf8')
      expect(docsHtml).toContain('data-docs-section="compare"')
      expect(docsHtml).toContain('Embed a compare block')
      expect(docsHtml).toContain('It costs nothing and sets no cookies.')
      expect(docsHtml).toContain('data-example-snippet="compare"')
      const key = docsHtml.match(/data-example-compare-key="([^"]+)"/)?.[1]
      expect(key).toBeTruthy()
      expect(fs.existsSync(path.join(embedDir, `${key}.html`))).toBe(true)
      expect(docsHtml).toContain(`https://neutralwire.org/embed/compare/${key}`)
    })

    test('sitemap lists every embed compare URL and no script runtime is in an embed', () => {
      const sitemap = fs.readFileSync(path.join(OUT, 'sitemap.xml'), 'utf8')
      const embedUrls = [...sitemap.matchAll(/<loc>https:\/\/neutralwire\.org(\/embed\/compare\/[^<]+)<\/loc>/g)]
      expect(embedUrls.length).toBe(dataset.pairs.length)
      expect(sitemap).toContain(
        `<loc>https://neutralwire.org/embed/compare/${sample.key}</loc>`,
      )
      const html = fs.readFileSync(path.join(embedDir, `${sample.key}.html`), 'utf8')
      expect(html).not.toContain('self.__next_f')
      expect(html).not.toMatch(/<script[^>]+src=/)
      expect(html).not.toContain('_next/static')
      expect(compareStaticParams().length).toBe(dataset.pairs.length)
      expect(typeof ComparePairPage).toBe('function')
      expect(typeof CompareIndexPage).toBe('function')
    })
  })
}
