/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import {
  HOME_LATEST_STORY_LINKS,
  STORY_PAGE_LIMIT,
  selectNewestStoryPages,
} from '../src/lib/story-pages'
import {
  SITEMAP_STORY_LIMIT,
  buildSitemapEntries,
} from '../src/lib/sitemap-entries'
import {
  buildNewsArticleJsonLd,
  buildStoryMetadata,
  storyCanonicalUrl,
} from '../src/lib/story-seo'

function makeStories(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `story-${i}`,
    title: `Story number ${i}`,
    latestSeen: Date.UTC(2026, 11, 1) + i * 1000,
  }))
}

describe('static story page selection', () => {
  test('story page cap stays 1000 and home keeps the top 20 links', () => {
    expect(STORY_PAGE_LIMIT).toBe(1000)
    expect(SITEMAP_STORY_LIMIT).toBe(1000)
    expect(HOME_LATEST_STORY_LINKS).toBe(20)
  })

  test('selects the newest 1000 stories first by latestSeen', () => {
    const all = makeStories(1500)
    const picked = selectNewestStoryPages(all, STORY_PAGE_LIMIT)
    expect(picked.length).toBe(1000)
    expect(picked[0].id).toBe('story-1499')
    expect(picked[999].id).toBe('story-500')
    expect(picked.some((s) => s.id === 'story-499')).toBe(false)
  })

  test('sitemap contains 1000 story URLs, a deep sample and no stats or extension', () => {
    const picked = selectNewestStoryPages(makeStories(1500), STORY_PAGE_LIMIT)
    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: ['top'],
      stories: picked.map((s) => ({ id: s.id, lastmod: s.latestSeen ?? undefined })),
      maxStories: SITEMAP_STORY_LIMIT,
    })
    const urls = entries.map((e) => e.url)
    const storyEntries = entries.filter((e) => e.url.includes('/story/'))
    expect(storyEntries.length).toBe(1000)
    expect(urls).toContain('https://neutralwire.org/story/story-700')
    const sample = storyEntries.find((e) => e.url.endsWith('/story/story-700'))
    expect(sample?.lastModified?.getTime()).toBe(
      Date.UTC(2026, 11, 1) + 700 * 1000,
    )
    expect(urls).not.toContain('https://neutralwire.org/stats')
    expect(urls).not.toContain('https://neutralwire.org/extension')
  })
})

describe('sampled deep story page SEO', () => {
  const topic = {
    topicId: 'story-700',
    title: 'A sampled deep story from the new range',
    summary: 'A useful neutral summary.',
    firstSeen: Date.UTC(2026, 11, 20, 10, 0, 0),
    latestSeen: Date.UTC(2026, 11, 21, 12, 30, 0),
    imageUrl: null,
    articles: [
      { sourceId: 'bbc', sourceName: 'BBC News', leaning: 'center', link: 'https://www.bbc.com/news/x' },
      { sourceId: 'cnn', sourceName: 'CNN', leaning: 'left', link: 'https://www.cnn.com/x' },
    ],
  }

  test('still has NewsArticle JSON-LD and canonical tag metadata', () => {
    const meta = buildStoryMetadata('story-700', topic as never, null)
    expect(meta.alternates?.canonical).toBe(storyCanonicalUrl('story-700'))
    expect(meta.alternates?.canonical).toBe('https://neutralwire.org/story/story-700')
    const ld = JSON.parse(buildNewsArticleJsonLd('story-700', topic as never, null))
    expect(ld['@type']).toBe('NewsArticle')
    expect(ld.headline).toBe('A sampled deep story from the new range')
    expect(ld.url).toBe('https://neutralwire.org/story/story-700')
    expect(ld.publisher.name).toBe('NeutralWire')
  })
})
