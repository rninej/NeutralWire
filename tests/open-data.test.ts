/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import {
  OPEN_DATA_ATTRIBUTION,
  buildOpenData,
  parseNewsSources,
} from '../src/lib/open-data-core.mjs'

describe('parseNewsSources', () => {
  test('reads outlets and labels, skipping nested feed objects', () => {
    const text = `
      export const CATEGORIES = ['top'] as const
      export const NEWS_SOURCES: NewsSource[] = [
        {
          id: 'guardian',
          name: 'The Guardian',
          homepage: 'https://www.theguardian.com',
          leaning: 'left',
          country: 'UK',
          feeds: [
            { url: 'https://www.theguardian.com/world/rss', category: 'world' },
          ],
        },
        {
          id: 'bbc',
          name: 'BBC News',
          homepage: 'https://www.bbc.com/news',
          leaning: 'center',
          country: 'UK',
          feeds: [{ url: 'https://feeds.bbci.co.uk/rss.xml', category: 'top' }],
        },
        {
          id: 'broken',
          name: 'No rating',
          leaning: 'far-left',
          feeds: [],
        },
      ]
      export function leanSources(leaning: Leaning) { return NEWS_SOURCES }
    `
    const outlets = parseNewsSources(text)
    expect(outlets).toEqual([
      {
        id: 'guardian',
        name: 'The Guardian',
        homepage: 'https://www.theguardian.com',
        country: 'UK',
        rating: 'left',
      },
      {
        id: 'bbc',
        name: 'BBC News',
        homepage: 'https://www.bbc.com/news',
        country: 'UK',
        rating: 'center',
      },
    ])
  })

  test('handles missing input', () => {
    expect(parseNewsSources('')).toEqual([])
    expect(parseNewsSources(null)).toEqual([])
  })
})

describe('buildOpenData', () => {
  const sources = [
    { id: 'guardian', name: 'The Guardian', homepage: 'https://www.theguardian.com', country: 'UK', rating: 'left' },
    { id: 'bbc', name: 'BBC News', homepage: 'https://www.bbc.com/news', country: 'UK', rating: 'center' },
    { id: 'mail', name: 'Daily Mail', homepage: 'https://www.dailymail.co.uk', country: 'UK', rating: 'right' },
  ]

  test('lists each story with its outlets and rating, deduped per outlet', () => {
    const data = buildOpenData({
      sources,
      stories: [
        {
          id: 's1',
          topic: {
            topicId: 's1',
            title: 'A story',
            latestSeen: 1000,
            articles: [
              { sourceId: 'guardian', sourceName: 'The Guardian', leaning: 'left', link: 'https://example.com/a' },
              { sourceId: 'guardian', sourceName: 'The Guardian', leaning: 'left', link: 'https://example.com/b' },
              { sourceId: 'bbc', sourceName: 'BBC News', leaning: 'center', link: 'https://example.com/c' },
              { sourceId: 'mail', sourceName: 'Daily Mail', leaning: 'right', link: 'https://example.com/d' },
              { sourceName: 'Unknown Outlet', leaning: 'right', link: 'https://example.com/e' },
            ],
          },
        },
        { topic: { title: 'No id' } },
      ],
      generatedAt: '2026-12-28T00:00:00.000Z',
      snapshotUpdatedAt: '2026-12-28T00:00:00.000Z',
    })

    expect(data.attribution).toBe('Source: NeutralWire (neutralwire.org)')
    expect(OPEN_DATA_ATTRIBUTION).toBe('Source: NeutralWire (neutralwire.org)')
    expect(data.license.data).toBe('CC BY 4.0')
    expect(data.license.code).toBe('MIT')
    expect(data.rating.judgement.toLowerCase()).toContain('editorial judgement, not a fact')
    expect(data.outletCount).toBe(3)
    expect(data.storyCount).toBe(1)
    expect(data.stories[0].id).toBe('s1')
    expect(data.stories[0].url).toBe('https://neutralwire.org/story/s1')
    expect(data.stories[0].outletCount).toBe(4)
    expect(data.stories[0].counts).toEqual({ left: 1, center: 1, right: 2 })
    expect(data.stories[0].outlets[0]).toEqual({
      id: 'guardian',
      name: 'The Guardian',
      rating: 'left',
      url: 'https://example.com/a',
    })
    expect(data.stories[0].outlets[3].name).toBe('Unknown Outlet')
    expect(data.stories[0].outlets[3].rating).toBe('right')
  })

  test('uses the outlet registry when an article has no leaning', () => {
    const data = buildOpenData({
      sources,
      stories: [
        {
          id: 's2',
          topic: {
            topicId: 's2',
            title: 'Fallback label',
            articles: [{ sourceId: 'bbc', sourceName: 'BBC News', link: 'https://example.com/x' }],
          },
        },
      ],
    })
    expect(data.stories[0].outlets[0].rating).toBe('center')
    expect(data.stories[0].counts).toEqual({ left: 0, center: 1, right: 0 })
  })

  test('does not invent a rating for an unknown outlet', () => {
    const data = buildOpenData({
      sources: [],
      stories: [
        {
          id: 's3',
          topic: {
            topicId: 's3',
            title: 'Unknown',
            articles: [{ sourceName: 'Mystery', link: 'https://example.com/y' }],
          },
        },
      ],
    })
    expect(data.stories[0].outlets[0].rating).toBeNull()
    expect(data.stories[0].outlets[0].id).toBe('')
  })
})
