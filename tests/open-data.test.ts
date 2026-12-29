/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import {
  OPEN_DATA_ATTRIBUTION,
  buildOpenData,
  parseNewsSources,
} from '../src/lib/open-data-core.mjs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import DataPage from '../src/app/data/page'
import {
  buildOpenDataJsonLd,
  serializeOpenDataJsonLd,
} from '../src/lib/open-data-schema'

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

describe('open data JSON-LD', () => {
  const sample = {
    outlets: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    stories: [
      { latestSeen: Date.UTC(2026, 6, 31, 20, 57, 44) },
      { latestSeen: Date.UTC(2026, 11, 28, 6, 43, 58) },
      { latestSeen: null },
    ],
  }

  test('serialised JSON parses and has the dataset fields', () => {
    const serialised = serializeOpenDataJsonLd(sample)
    expect(typeof serialised).toBe('string')
    const ld = JSON.parse(serialised as string)
    expect(ld['@context']).toBe('https://schema.org')
    expect(ld['@type']).toBe('Dataset')
    expect(ld.name).toBe('NeutralWire open data')
    expect(ld.description).toBe(
      'Media-bias ratings for 3 news outlets and 3 recent stories, with links to each publisher.',
    )
    expect(ld.url).toBe('https://neutralwire.org/data')
    expect(ld.identifier).toEqual({
      '@type': 'PropertyValue',
      propertyID: 'DOI',
      value: '10.5281/zenodo.25737933',
    })
    expect(ld.sameAs).toEqual([
      'https://huggingface.co/datasets/neutralwire/neutralwire-open-data',
      'https://zenodo.org/records/25737933',
    ])
    expect(serialised).toContain('10.5281/zenodo.25737933')
    expect(ld.license).toBe('https://creativecommons.org/licenses/by/4.0/')
    expect(ld.creator).toEqual({
      '@type': 'Organization',
      name: 'NeutralWire',
      url: 'https://neutralwire.org',
    })
    expect(ld.publisher).toEqual(ld.creator)
    expect(ld.isAccessibleForFree).toBe(true)
    expect(ld.distribution).toEqual([
      {
        '@type': 'DataDownload',
        contentUrl: 'https://neutralwire.org/data/open-data.json',
        encodingFormat: 'application/json',
      },
    ])
    expect(ld.temporalCoverage).toBe('2026-07-31/2026-12-28')
  })

  test('returns null when counts are missing instead of inventing numbers', () => {
    expect(buildOpenDataJsonLd(null)).toBeNull()
    expect(buildOpenDataJsonLd({ outlets: [] })).toBeNull()
    expect(serializeOpenDataJsonLd({})).toBeNull()
  })

  test('/data page shows the citation line, DOI and Zenodo record links, and DOI JSON-LD', () => {
    const html = renderToStaticMarkup(createElement(DataPage))
    expect(html).toContain(
      'Cite this dataset: Jain, Arnav (2026). NeutralWire open data: outlet',
    )
    expect(html).toContain(
      'left, centre and right labels with story coverage (December 2026).',
    )
    expect(html).toContain('https://doi.org/10.5281/zenodo.25737933')
    expect(html).toContain('https://zenodo.org/records/25737933')
    expect(html).toContain('(CC BY 4.0)')
    expect(html).toContain(
      'https://huggingface.co/datasets/neutralwire/neutralwire-open-data',
    )
    expect(html).toContain(
      'https://huggingface.co/spaces/neutralwire/left-centre-right',
    )
    const jsonLdMatch = html.match(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
    )
    expect(jsonLdMatch).not.toBeNull()
    const jsonLd = JSON.parse(jsonLdMatch![1])
    expect(jsonLd.identifier).toEqual({
      '@type': 'PropertyValue',
      propertyID: 'DOI',
      value: '10.5281/zenodo.25737933',
    })
    expect(jsonLd.sameAs).toContain('https://zenodo.org/records/25737933')
  })
})
