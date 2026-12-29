/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import {
  blueskyShareUrl,
  redditShareUrl,
  storyShareUrl,
  whatsappShareUrl,
  xShareUrl,
} from '../src/lib/share'
import { cardHeadline, outletNames, sourcesLine, storyCardPath } from '../src/lib/share-card'
import { categoryMeta } from '../src/lib/category-meta'
import { SITEMAP_STORY_LIMIT, buildSitemapEntries } from '../src/lib/sitemap-entries'

describe('share URL builders', () => {
  test('builds an absolute story URL and strips trailing slashes', () => {
    expect(storyShareUrl('https://neutralwire.org/', 'a1g36256')).toBe(
      'https://neutralwire.org/story/a1g36256',
    )
    expect(storyShareUrl('https://neutralwire.org', 'a/b c')).toBe(
      'https://neutralwire.org/story/a%2Fb%20c',
    )
  })

  test('encodes title and url for X, WhatsApp and Reddit', () => {
    const url = 'https://neutralwire.org/story/x'
    const title = 'A & B story?'
    const x = new URL(xShareUrl(url, title))
    expect(x.origin + x.pathname).toBe('https://x.com/intent/post')
    expect(x.searchParams.get('url')).toBe(url)
    expect(x.searchParams.get('text')).toBe(title)

    const wa = new URL(whatsappShareUrl(url, title))
    expect(wa.origin + wa.pathname).toBe('https://wa.me/')
    expect(wa.searchParams.get('text')).toBe(`${title} ${url}`)

    const reddit = new URL(redditShareUrl(url, title))
    expect(reddit.origin + reddit.pathname).toBe('https://www.reddit.com/submit')
    expect(reddit.searchParams.get('url')).toBe(url)
    expect(reddit.searchParams.get('title')).toBe(title)
  })

  test('builds a Bluesky intent with title and canonical story URL', () => {
    const url = storyShareUrl('https://neutralwire.org', 'story id')
    expect(url).toBe('https://neutralwire.org/story/story%20id')
    const bsky = new URL(blueskyShareUrl(url, 'A & B story?'))
    expect(bsky.origin + bsky.pathname).toBe('https://bsky.app/intent/compose')
    expect(bsky.searchParams.get('text')).toBe(`A & B story? ${url}`)
    expect(bsky.searchParams.get('text')).toContain('https://neutralwire.org/story/')
    expect(blueskyShareUrl('https://neutralwire.org/story/x', '')).toBe(
      'https://bsky.app/intent/compose?text=https%3A%2F%2Fneutralwire.org%2Fstory%2Fx',
    )
  })
})

describe('share card helpers', () => {
  test('storyCardPath encodes the id', () => {
    expect(storyCardPath('abc123')).toBe('/share/story/abc123.png')
    expect(storyCardPath('a/b')).toBe('/share/story/a%2Fb.png')
  })

  test('cardHeadline keeps short titles and shortens long ones at a word', () => {
    expect(cardHeadline('Short headline')).toBe('Short headline')
    expect(cardHeadline('  spaced   out  ')).toBe('spaced out')
    expect(cardHeadline('')).toContain('left, centre and right')
    const long = 'word '.repeat(40).trim()
    const out = cardHeadline(long, 50)
    expect(out.length).toBeLessThanOrEqual(51)
    expect(out.endsWith('…')).toBe(true)
    expect(out).not.toContain('  ')
  })

  test('outletNames dedupes and caps', () => {
    const articles = [
      { sourceName: 'BBC' },
      { sourceName: 'bbc' },
      { sourceName: 'Reuters' },
      { sourceName: 'AP' },
      { sourceName: 'Guardian' },
    ]
    expect(outletNames(articles, 2)).toEqual(['BBC', 'Reuters'])
    expect(outletNames(null)).toEqual([])
  })

  test('sourcesLine shows names and extra count', () => {
    const articles = [
      { sourceName: 'BBC' },
      { sourceName: 'Reuters' },
      { sourceName: 'AP' },
      { sourceName: 'Guardian' },
      { sourceName: 'BBC' },
    ]
    expect(sourcesLine(articles, 2)).toBe('BBC · Reuters + 2 more')
    expect(sourcesLine([], 3)).toBe('Multiple outlets, one story')
  })
})

describe('categoryMeta', () => {
  test('returns title, description and path for known categories', () => {
    const meta = categoryMeta('world')
    expect(meta).not.toBeNull()
    expect(meta!.title).toContain('World')
    expect(meta!.description.length).toBeGreaterThan(20)
    expect(meta!.path).toBe('/?category=world')
  })

  test('returns null for unknown or missing slugs', () => {
    expect(categoryMeta('not-a-category')).toBeNull()
    expect(categoryMeta(undefined)).toBeNull()
  })
})

describe('buildSitemapEntries', () => {
  test('includes static pages, categories and recent story URLs', () => {
    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: ['world', 'top'],
      stories: [
        { id: 's1', lastmod: Date.UTC(2026, 11, 23) },
        { id: 's1', lastmod: Date.UTC(2026, 11, 23) },
        { id: 's2' },
      ],
      now: new Date(Date.UTC(2026, 11, 23)),
    })
    const urls = entries.map((e) => e.url)
    expect(urls).toContain('https://neutralwire.org')
    expect(urls).toContain('https://neutralwire.org/privacy')
    expect(urls).not.toContain('https://neutralwire.org/stats')
    expect(urls).not.toContain('https://neutralwire.org/extension')
    expect(urls).toContain('https://neutralwire.org/data')
    expect(urls).toContain('https://neutralwire.org/free-ground-news-alternative')
    expect(urls).toContain('https://neutralwire.org/compare-left-centre-right-news')
    expect(urls).toContain('https://neutralwire.org/?category=world')
    expect(urls).toContain('https://neutralwire.org/story/s1')
    expect(urls).toContain('https://neutralwire.org/story/s2')
    // duplicate story id is only listed once
    expect(urls.filter((u) => u.endsWith('/story/s1')).length).toBe(1)
    const s1 = entries.find((e) => e.url.endsWith('/story/s1'))
    expect(s1?.lastModified?.toISOString()).toBe('2026-12-23T00:00:00.000Z')
  })

  test('caps the number of story URLs', () => {
    const stories = Array.from({ length: SITEMAP_STORY_LIMIT + 50 }, (_, i) => ({ id: `id${i}` }))
    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: [],
      stories,
      maxStories: SITEMAP_STORY_LIMIT,
    })
    const storyUrls = entries.filter((e) => e.url.includes('/story/'))
    expect(storyUrls.length).toBe(SITEMAP_STORY_LIMIT)
    expect(storyUrls[0].url).toBe('https://neutralwire.org/story/id0')
  })

  test('skips empty ids', () => {
    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: [],
      stories: [{ id: '' }, { id: 'ok' }],
    })
    const storyUrls = entries.filter((e) => e.url.includes('/story/'))
    expect(storyUrls.map((e) => e.url)).toEqual(['https://neutralwire.org/story/ok'])
  })
})
