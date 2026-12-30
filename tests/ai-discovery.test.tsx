/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import MethodPage from '../src/app/method/page'
import CitePage from '../src/app/cite/page'
import { buildSiteOrganizationJsonLd } from '../src/lib/site-jsonld'
import { METHOD_FAQ_ITEMS, buildMethodFaqJsonLd } from '../src/lib/method-faq'
import { buildLlmsText, buildLlmsFullText } from '../src/lib/llms-content.mjs'

describe('AI and search discovery', () => {
  test('site JSON-LD is a NewsMediaOrganization with name, URL and logo', () => {
    const ld = buildSiteOrganizationJsonLd()
    expect(ld['@context']).toBe('https://schema.org')
    expect(ld['@type']).toBe('NewsMediaOrganization')
    expect(ld.name).toBe('NeutralWire')
    expect(ld.url).toBe('https://neutralwire.org/')
    expect((ld.logo as { url?: string }).url).toBe('https://neutralwire.org/icon-512.png')
    expect(ld.publishingPrinciples).toBe('https://neutralwire.org/method')
  })

  test('method page shows the FAQ and embeds matching FAQPage JSON-LD', () => {
    const html = renderToStaticMarkup(<MethodPage />)
    const match = html.match(/<script type="application\/ld\+json" data-faq-jsonld="">([\s\S]*?)<\/script>/)
    expect(match).not.toBeNull()
    const ld = JSON.parse(match![1])
    expect(ld['@type']).toBe('FAQPage')
    expect(ld.mainEntity.length).toBe(METHOD_FAQ_ITEMS.length)
    expect(buildMethodFaqJsonLd().mainEntity.length).toBe(METHOD_FAQ_ITEMS.length)
    for (const item of METHOD_FAQ_ITEMS) {
      expect(html).toContain(item.question)
      expect(html).toContain(item.answer)
      expect(ld.mainEntity.some((q: { name: string }) => q.name === item.question)).toBe(true)
    }
  })

  test('cite page has one-line examples and the CC BY 4.0 licence', () => {
    const html = renderToStaticMarkup(<CitePage />)
    expect(html).toContain('How to cite NeutralWire')
    expect(html).toContain('data-cite="story"')
    expect(html).toContain('data-cite="dataset"')
    expect(html).toContain('https://doi.org/10.5281/zenodo.25737933')
    expect(html).toContain('CC BY 4.0')
    expect(html).toContain('creativecommons.org/licenses/by/4.0')
    expect(html).toContain('Source: NeutralWire (neutralwire.org)')
    expect(html).toContain('href="/llms.txt"')
  })

  test('llms.txt and llms-full.txt list the counts, key pages and data endpoints', () => {
    const data = { outletCount: 96, storyCount: 2043, snapshotUpdatedAt: '2026-12-29T20:03:29.186Z' }
    const short = buildLlmsText(data)
    const full = buildLlmsFullText(data)
    for (const text of [short, full]) {
      expect(text).toContain('2,043 stories from 96 outlets')
      for (const url of [
        'https://neutralwire.org/api/v1/feed',
        'https://neutralwire.org/api/news',
        'https://neutralwire.org/data/open-data.json',
        'https://neutralwire.org/data/stories/<id>.json',
        'https://neutralwire.org/feeds/neutralwire.opml',
        'https://neutralwire.org/outlets/',
        'https://neutralwire.org/alternatives/',
        'https://neutralwire.org/compare/',
        'https://neutralwire.org/method/',
      ]) {
        expect(text).toContain(url)
      }
      expect(text).toContain('CC BY 4.0')
    }
    expect(full).toContain('10.5281/zenodo.25737933')
    expect(short.length).toBeLessThan(full.length)
  })
})
