/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import {
  buildNewsArticleJsonLd,
  buildStoryMetadata,
  storyCanonicalUrl,
} from '../src/lib/story-seo'

const topic = {
  topicId: 'known-story',
  title: 'Known story title across left, centre and right',
  summary: 'A useful neutral summary of the story.',
  firstSeen: Date.UTC(2026, 11, 28, 8, 42, 0),
  latestSeen: Date.UTC(2026, 11, 29, 3, 43, 21, 258),
  imageUrl: null,
  articles: [
    {
      sourceId: 'bbc',
      sourceName: 'BBC News',
      leaning: 'center',
      link: 'https://www.bbc.com/news/articles/one',
    },
    {
      sourceId: 'cnn',
      sourceName: 'CNN',
      leaning: 'left',
      link: 'https://www.cnn.com/2026/12/28/world/story/index.html',
    },
    {
      sourceId: 'bbc',
      sourceName: 'BBC News',
      leaning: 'center',
      link: 'https://www.bbc.com/news/articles/two',
    },
  ],
}

describe('story page SEO', () => {
  test('NewsArticle JSON-LD parses with headline, dates, URL, publisher and outlet mentions', () => {
    const raw = buildNewsArticleJsonLd('known-story', topic as never, null)
    const ld = JSON.parse(raw)
    expect(ld['@context']).toBe('https://schema.org')
    expect(ld['@type']).toBe('NewsArticle')
    expect(ld.headline).toBe('Known story title across left, centre and right')
    expect(ld.datePublished).toBe('2026-12-28T08:42:00.000Z')
    expect(ld.dateModified).toBe('2026-12-29T03:43:21.258Z')
    expect(ld.url).toBe(storyCanonicalUrl('known-story'))
    expect(ld.url).toBe('https://neutralwire.org/story/known-story')
    expect(ld.mainEntityOfPage).toEqual({
      '@type': 'WebPage',
      '@id': 'https://neutralwire.org/story/known-story',
    })
    expect(ld.publisher.name).toBe('NeutralWire')
    expect(ld.publisher.logo).toEqual({
      '@type': 'ImageObject',
      url: 'https://neutralwire.org/icon-512.png',
    })
    expect(ld.author).toEqual({
      '@type': 'Organization',
      name: 'NeutralWire',
      url: 'https://neutralwire.org',
    })
    expect(ld.about).toContainEqual({
      '@type': 'Thing',
      name: 'Known story title across left, centre and right',
    })
    expect(ld.isAccessibleForFree).toBe(true)
    expect(ld.mentions).toEqual([
      {
        '@type': 'Organization',
        name: 'BBC News',
        url: 'https://neutralwire.org/outlet/bbc-news',
      },
      {
        '@type': 'Organization',
        name: 'CNN',
        url: 'https://neutralwire.org/outlet/cnn',
      },
    ])
    expect(raw).not.toContain('http://')
  })

  test('one-outlet fallback description uses the singular', () => {
    const oneOutlet = {
      ...topic,
      summary: '',
      articles: [topic.articles[0]],
    }
    const meta = buildStoryMetadata('one-outlet', oneOutlet as never, null)
    expect(meta.description).toBe(
      'How 1 outlet across the political spectrum cover this story.',
    )
    expect(String(meta.description)).not.toContain('1 outlets')
    const ld = JSON.parse(buildNewsArticleJsonLd('one-outlet', oneOutlet as never, null))
    expect(ld.description).toContain('How 1 outlet')
    expect(ld.description).not.toContain('1 outlets')
  })

  test('story metadata has the canonical tag URL, OG/Twitter title and share image', () => {
    const meta = buildStoryMetadata('known-story', topic as never, null)
    const canonical = 'https://neutralwire.org/story/known-story'
    expect(meta.alternates?.canonical).toBe(canonical)
    expect(meta.openGraph?.title).toBe('Known story title across left, centre and right')
    expect(meta.openGraph?.url).toBe(canonical)
    expect(JSON.stringify(meta.openGraph?.images)).toContain(
      'https://neutralwire.org/share/story/known-story.png',
    )
    expect(JSON.stringify(meta.twitter)).toContain('summary_large_image')
    expect(meta.twitter?.title).toBe('Known story title across left, centre and right')
    expect(JSON.stringify(meta.twitter?.images)).toContain(
      'https://neutralwire.org/share/story/known-story.png',
    )
  })
})
