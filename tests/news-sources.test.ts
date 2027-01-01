/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import { NEWS_SOURCES } from '../src/lib/news-sources'

// These two existing registry entries have no configured RSS feeds. Keep
// them in the registry, but catch accidentally empty feeds for new sources.
const sourcesWithoutRss = new Set(['reuters-algolia', 'washingtonpost'])

function isHttpFeedUrl(value: unknown): boolean {
  if (typeof value !== 'string' || !/^https?:\/\/[^/?#]/i.test(value) || /\s/.test(value)) return false
  try {
    const url = new URL(value)
    return (url.protocol === 'http:' || url.protocol === 'https:') && Boolean(url.hostname)
  } catch {
    return false
  }
}

describe('news source registry', () => {
  test('contains sources to validate', () => {
    expect(NEWS_SOURCES.length).toBeGreaterThan(0)
  })

  for (const source of NEWS_SOURCES) {
    test(`${source.id} has a name and valid configured feed URLs`, () => {
      expect(source.name.trim().length).toBeGreaterThan(0)
      if (!sourcesWithoutRss.has(source.id)) {
        expect(source.feeds.length).toBeGreaterThan(0)
      }
      for (const feed of source.feeds) {
        expect(isHttpFeedUrl(feed.url)).toBe(true)
      }
    })
  }

  test('rejects missing, relative and malformed feed URLs', () => {
    for (const url of [undefined, '', '/feed.xml', 'ftp://example.com/rss', 'https://', 'https:///example.com/rss', 'https://exa mple.com/rss']) {
      expect(isHttpFeedUrl(url)).toBe(false)
    }
    expect(isHttpFeedUrl('http://example.com/rss')).toBe(true)
    expect(isHttpFeedUrl('https://example.com/rss?q=world')).toBe(true)
  })
})
