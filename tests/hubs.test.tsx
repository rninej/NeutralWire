/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { buildHubCatalog } from '../src/lib/hubs-core.mjs'
import { renderFeedXml, validateRssXml } from '../src/lib/feeds-core.mjs'
import { buildSitemapEntries } from '../src/lib/sitemap-entries'
import { isStaticContentPage } from '../scripts/static-page-transform.mjs'
import { CountriesIndexView } from '../src/app/countries/page'
import { TopicsIndexView } from '../src/app/topics/page'
import {
  CountryHubView,
  buildCountryHubMetadata,
} from '../src/app/country/[slug]/page'
import {
  TopicHubView,
  buildTopicHubMetadata,
} from '../src/app/topic/[slug]/page'
import type { CountryHub, TopicHub } from '../src/lib/hubs-data'

const OUTLETS = [
  { id: 'bbc', name: 'BBC News', rating: 'center', country: 'UK' },
  { id: 'guardian', name: 'The Guardian', rating: 'left', country: 'UK' },
  { id: 'mail', name: 'Daily Mail', rating: 'right', country: 'UK' },
  { id: 'sky', name: 'Sky News', rating: 'center', country: 'GB' },
  { id: 'cnn', name: 'CNN', rating: 'left', country: 'US' },
  { id: 'fox', name: 'Fox News', rating: 'right', country: 'US' },
]

const STORIES = [
  {
    id: 's1',
    title: 'UK budget story',
    latestSeen: 5000,
    outletCount: 4,
    counts: { left: 2, center: 1, right: 1 },
    outlets: [
      { id: 'bbc', name: 'BBC News', rating: 'center' },
      { id: 'guardian', name: 'The Guardian', rating: 'left' },
      { id: 'fox', name: 'Fox News', rating: 'right' },
      { id: 'cnn', name: 'CNN', rating: 'left' },
    ],
  },
  {
    id: 's2',
    title: 'UK politics story',
    latestSeen: 4000,
    outletCount: 3,
    counts: { left: 1, center: 1, right: 1 },
    outlets: [
      { id: 'guardian', name: 'The Guardian', rating: 'left' },
      { id: 'mail', name: 'Daily Mail', rating: 'right' },
      { id: 'bbc', name: 'BBC News', rating: 'center' },
    ],
  },
  {
    id: 's3',
    title: 'US world story',
    latestSeen: 3000,
    outletCount: 2,
    counts: { left: 1, center: 0, right: 1 },
    outlets: [
      { id: 'cnn', name: 'CNN', rating: 'left' },
      { id: 'fox', name: 'Fox News', rating: 'right' },
    ],
  },
]

const RAW_STORIES = [
  {
    id: 's1',
    topic: {
      articles: [
        { sourceId: 'bbc', sourceName: 'BBC News', category: 'technology', leaning: 'center' },
        { sourceId: 'guardian', sourceName: 'The Guardian', category: 'technology', leaning: 'left' },
        { sourceId: 'cnn', sourceName: 'CNN', category: 'technology', leaning: 'left' },
        { sourceId: 'fox', sourceName: 'Fox News', category: 'world', leaning: 'right' },
      ],
    },
  },
  {
    id: 's2',
    topic: {
      articles: [
        { sourceId: 'guardian', sourceName: 'The Guardian', category: 'politics', leaning: 'left' },
        { sourceId: 'mail', sourceName: 'Daily Mail', category: 'politics', leaning: 'right' },
        { sourceId: 'bbc', sourceName: 'BBC News', category: 'technology', leaning: 'center' },
      ],
    },
  },
  {
    id: 's3',
    topic: {
      articles: [
        { sourceId: 'cnn', sourceName: 'CNN', category: 'world', leaning: 'left' },
        { sourceId: 'fox', sourceName: 'Fox News', category: 'world', leaning: 'right' },
      ],
    },
  },
]

const PAIRS = [
  { key: 'cnn-vs-fox-news', a: { id: 'cnn', name: 'CNN', slug: 'cnn' }, b: { id: 'fox', name: 'Fox News', slug: 'fox-news' }, sharedCount: 20 },
  { key: 'bbc-news-vs-daily-mail', a: { id: 'bbc', name: 'BBC News', slug: 'bbc-news' }, b: { id: 'mail', name: 'Daily Mail', slug: 'daily-mail' }, sharedCount: 12 },
]

function fixtureCatalog() {
  return buildHubCatalog(
    { outlets: OUTLETS, stories: STORIES },
    RAW_STORIES,
    PAIRS,
    { updatedAt: '2026-12-29T00:00:00.000Z' },
  ) as {
    countries: CountryHub[]
    topics: TopicHub[]
    countryFeeds: { slug: string; count: number; items: { id: string }[] }[]
  }
}

describe('country and topic hubs', () => {
  test('country hubs merge GB into UK and count outlets, stories, leans and pairs', () => {
    const catalog = fixtureCatalog()
    expect(catalog.countries.map((hub) => hub.slug).sort()).toEqual(['uk', 'us'])
    const uk = catalog.countries.find((hub) => hub.slug === 'uk')!
    expect(uk.name).toBe('UK')
    expect(uk.outletCount).toBe(4)
    expect(uk.storyCount).toBe(2)
    expect(uk.leanSplit.counts).toEqual({ left: 2, center: 2, right: 1 })
    expect(uk.leanSplit.total).toBe(5)
    expect(uk.leanSplit.percents).toEqual({ left: 40, center: 40, right: 20 })
    expect(uk.latestStories.map((story) => story.id)).toEqual(['s1', 's2'])
    expect(uk.widestStories.map((story) => story.id)).toEqual(['s1', 's2'])
    const guardian = uk.outlets.find((outlet) => outlet.slug === 'the-guardian')!
    expect(guardian.storyCount).toBe(2)
    expect(uk.outlets.find((outlet) => outlet.slug === 'sky-news')?.storyCount).toBe(0)
    expect(uk.topComparePairs.map((pair) => pair.key)).toEqual(['bbc-news-vs-daily-mail'])
  })

  test('topic hubs count category stories and outlets covering them', () => {
    const catalog = fixtureCatalog()
    const tech = catalog.topics.find((hub) => hub.slug === 'technology')!
    expect(tech.label).toBe('Technology')
    expect(tech.storyCount).toBe(2)
    expect(tech.outletCount).toBe(3)
    expect(tech.leanSplit.counts).toEqual({ left: 1, center: 2, right: 0 })
    expect(tech.leanSplit.percents).toEqual({ left: 33, center: 67, right: 0 })
    expect(tech.latestStories.map((story) => story.id)).toEqual(['s1', 's2'])
    expect(tech.outlets.find((outlet) => outlet.slug === 'bbc-news')?.storyCount).toBe(2)
    const world = catalog.topics.find((hub) => hub.slug === 'world')!
    expect(world.leanSplit.counts).toEqual({ left: 1, center: 0, right: 2 })
    expect(world.leanSplit.percents).toEqual({ left: 33, center: 0, right: 67 })
  })

  test('country feeds are valid RSS with country stories', () => {
    const ukFeed = fixtureCatalog().countryFeeds.find((feed) => feed.slug === 'uk')!
    expect(ukFeed.count).toBe(2)
    expect(ukFeed.items.map((item) => item.id)).toEqual(['s1', 's2'])
    const checked = validateRssXml(renderFeedXml(ukFeed as never))
    expect(checked.ok).toBe(true)
    expect(checked.itemCount).toBe(2)
  })

  test('metadata, hub views and indexes show real numbers and links', () => {
    const catalog = fixtureCatalog()
    const uk = catalog.countries.find((hub) => hub.slug === 'uk')!
    const tech = catalog.topics.find((hub) => hub.slug === 'technology')!
    const countryMeta = buildCountryHubMetadata(uk)
    expect(countryMeta.title).toContain('UK news coverage by outlet: 4 outlets, 2 stories, 40% left')
    expect(countryMeta.description).toContain('40% left, 40% centre and 20% right')
    const topicMeta = buildTopicHubMetadata(tech)
    expect(topicMeta.title).toContain('Technology news coverage: 2 stories, 3 outlets, 33% left')

    const countryHtml = renderToStaticMarkup(<CountryHubView hub={uk} />)
    expect(countryHtml).toContain('data-country-hub="uk"')
    expect(countryHtml).toContain('data-outlet-count="4"')
    expect(countryHtml).toContain('data-story-count="2"')
    expect(countryHtml).toContain('href="/outlet/the-guardian"')
    expect(countryHtml).toContain('href="/compare/bbc-news-vs-daily-mail"')
    expect(countryHtml).toContain('href="/story/s1"')
    expect(countryHtml).toContain('data-country-feed-link="/feed/country/uk.xml"')
    expect(countryHtml).toContain('data-country-compare="bbc-news-vs-daily-mail"')
    expect(countryHtml).toContain('data-split-left-percent="40"')
    expect(countryHtml).toContain('data-split-center-percent="40"')
    expect(countryHtml).toContain('data-split-right-percent="20"')
    expect(countryHtml).toContain('href="/method"')

    const topicHtml = renderToStaticMarkup(<TopicHubView hub={tech} />)
    expect(topicHtml).toContain('data-topic-hub="technology"')
    expect(topicHtml).toContain('data-story-count="2"')
    expect(topicHtml).toContain('href="/outlet/bbc-news"')
    expect(topicHtml).toContain('href="/story/s1"')

    const countriesHtml = renderToStaticMarkup(
      <CountriesIndexView countries={catalog.countries} />,
    )
    expect(countriesHtml).toContain('data-country-count="2"')
    expect(countriesHtml).toContain('data-country-row="uk"')
    expect(countriesHtml).toContain('data-country-row="us"')
    expect(countriesHtml).toContain('data-split-left-percent="40"')
    expect(countriesHtml).toContain('href="/method"')
    const topicsHtml = renderToStaticMarkup(<TopicsIndexView topics={catalog.topics} />)
    expect(topicsHtml).toContain('data-topic-count="3"')
    expect(topicsHtml).toContain('data-topic-row="technology"')
    expect(topicsHtml).toContain('data-topic-row="world"')
    expect(topicsHtml).toContain('data-topic-row="politics"')
  })

  test('sitemap and static-content transform include hub pages', () => {
    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: [],
      stories: [],
      countrySlugs: ['uk', 'uk', 'bad slug', { slug: 'us' }],
      topicSlugs: ['technology', 'technology', '../x'],
    })
    const urls = entries.map((entry) => entry.url)
    expect(urls).toContain('https://neutralwire.org/countries')
    expect(urls).toContain('https://neutralwire.org/topics')
    expect(urls).toContain('https://neutralwire.org/country/uk')
    expect(urls).toContain('https://neutralwire.org/country/us')
    expect(urls).toContain('https://neutralwire.org/topic/technology')
    expect(urls.filter((url) => url === 'https://neutralwire.org/country/uk').length).toBe(1)
    expect(isStaticContentPage('countries/index.html')).toBe(true)
    expect(isStaticContentPage('country/uk/index.html')).toBe(true)
    expect(isStaticContentPage('topics/index.html')).toBe(true)
    expect(isStaticContentPage('topic/technology/index.html')).toBe(true)
    expect(isStaticContentPage('country/uk/extra.html')).toBe(false)
  })
})

const DATA = path.join(process.cwd(), 'public', 'data')
const OUT = path.join(process.cwd(), 'out')
const HUBS_FILE = path.join(DATA, 'hubs.json')
if (fs.existsSync(HUBS_FILE) && fs.existsSync(path.join(OUT, 'index.html'))) {
  describe('built hub pages', () => {
    const hubs = JSON.parse(fs.readFileSync(HUBS_FILE, 'utf8')) as {
      countries: CountryHub[]
      topics: TopicHub[]
    }

    test('country and topic indexes list every hub and match live page files', () => {
      const countriesHtml = fs.readFileSync(path.join(OUT, 'countries', 'index.html'), 'utf8')
      expect((countriesHtml.match(/data-country-row=/g) || []).length).toBe(hubs.countries.length)
      expect(countriesHtml).toContain(`data-country-count="${hubs.countries.length}"`)
      for (const hub of hubs.countries) {
        expect(fs.existsSync(path.join(OUT, 'country', hub.slug, 'index.html'))).toBe(true)
        expect(countriesHtml).toContain(`/country/${hub.slug}`)
      }
      const topicsHtml = fs.readFileSync(path.join(OUT, 'topics', 'index.html'), 'utf8')
      expect((topicsHtml.match(/data-topic-row=/g) || []).length).toBe(hubs.topics.length)
      expect(topicsHtml).toContain(`data-topic-count="${hubs.topics.length}"`)
      for (const hub of hubs.topics) {
        expect(fs.existsSync(path.join(OUT, 'topic', hub.slug, 'index.html'))).toBe(true)
        expect(topicsHtml).toContain(`/topic/${hub.slug}`)
      }
    })

    test('sample hub pages are static, show matching counts and are in the sitemap', () => {
      const sitemap = fs.readFileSync(path.join(OUT, 'sitemap.xml'), 'utf8')
      expect(sitemap).toContain('<loc>https://neutralwire.org/countries</loc>')
      expect(sitemap).toContain('<loc>https://neutralwire.org/topics</loc>')
      const country = hubs.countries.find((hub) => hub.storyCount > 0)!
      const countryHtml = fs.readFileSync(
        path.join(OUT, 'country', country.slug, 'index.html'),
        'utf8',
      )
      expect(countryHtml).toContain(`data-country-hub="${country.slug}"`)
      expect(countryHtml).toContain(`data-outlet-count="${country.outletCount}"`)
      expect(countryHtml).toContain(`data-story-count="${country.storyCount}"`)
      expect(countryHtml).toContain(`data-country-feed-link="${country.feedPath}"`)
      expect(countryHtml).not.toContain('self.__next_f')
      expect(countryHtml).not.toMatch(/<script[^>]+src="\/_next\/static\/[^"]+\.js/)
      expect(sitemap).toContain(`<loc>https://neutralwire.org${country.pagePath}</loc>`)

      const topic = hubs.topics.find((hub) => hub.storyCount > 0)!
      const topicHtml = fs.readFileSync(
        path.join(OUT, 'topic', topic.slug, 'index.html'),
        'utf8',
      )
      expect(topicHtml).toContain(`data-topic-hub="${topic.slug}"`)
      expect(topicHtml).toContain(`data-outlet-count="${topic.outletCount}"`)
      expect(topicHtml).toContain(`data-story-count="${topic.storyCount}"`)
      expect(topicHtml).not.toContain('self.__next_f')
      expect(sitemap).toContain(`<loc>https://neutralwire.org${topic.pagePath}</loc>`)

      const feedFile = path.join(OUT, 'feed', 'country', `${country.slug}.xml`)
      const checked = validateRssXml(fs.readFileSync(feedFile, 'utf8'))
      expect(checked.ok).toBe(true)
      expect(checked.itemCount).toBeGreaterThan(0)
    })
  })
}
