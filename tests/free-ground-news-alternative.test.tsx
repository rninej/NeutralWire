/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import GroundNewsAlternativePage, {
  metadata,
} from '../src/app/free-ground-news-alternative/page'
import {
  FAQ_ITEMS,
  buildFaqJsonLd,
  serializeFaqJsonLd,
} from '../src/lib/free-ground-news-faq'
import { buildSitemapEntries } from '../src/lib/sitemap-entries'

const OUT = path.join(process.cwd(), 'out')
const BUILT_PAGE = path.join(OUT, 'free-ground-news-alternative', 'index.html')

function extractFaqLd(html: string): string {
  const match = html.match(
    /<script[^>]*data-faq-jsonld[^>]*>([\s\S]*?)<\/script>/,
  )
  expect(match).not.toBeNull()
  return match?.[1] || ''
}

describe('/free-ground-news-alternative page', () => {
  const html = renderToStaticMarkup(<GroundNewsAlternativePage />)

  test('has search metadata, canonical and Open Graph tags', () => {
    expect(String(metadata.title)).toContain('Free Ground News alternative')
    expect(String(metadata.description)).toContain(
      'groups the same story from left, centre and right outlets',
    )
    expect(metadata.alternates?.canonical).toBe('/free-ground-news-alternative')
    expect(metadata.openGraph).toBeDefined()
    const og = metadata.openGraph as Record<string, unknown>
    expect(String(og.title)).toContain('Free Ground News alternative')
    expect(String(og.description)).toContain('left, centre and right')
    expect(og.url).toBe('/free-ground-news-alternative')
  })

  test('gives a direct first answer: what it is, free, no account needed', () => {
    expect(html).toContain('data-direct-answer')
    expect(html).toContain(
      'NeutralWire is a free news comparison site that groups the same story from left, centre and right outlets and shows how each side covers it.',
    )
    expect(html).toContain(
      'It costs nothing, and you do not need an account to read it.',
    )
  })

  test('lists only features that exist today', () => {
    for (const text of [
      'Story pages',
      'per-outlet lean counts',
      '1,000 story pages',
      'up to 2,000 recent stories',
      'embeddable widget',
      'RSS feed',
      '/feed.xml',
      '/feed.json',
      'Open data',
      'CC BY 4.0',
      '10.5281/zenodo.25737933',
      '/data',
      'browser extension',
      'still in Mozilla review',
      '/extension',
      'No tracking or ads on story pages.',
    ]) {
      expect(html).toContain(text)
    }
  })

  test('states the honest limits and does not criticise another product or price', () => {
    expect(html).toContain('no mobile app yet')
    expect(html).toContain('no personalised feed yet')
    expect(html).toContain('Notifications are not turned on by default')
    expect(html).not.toMatch(/\$\d/)
    expect(html).not.toContain('overpriced')
    expect(html).not.toContain('expensive')
  })

  test('has an FAQ block and links back home and to /alternatives', () => {
    expect(html).toContain('data-faq-block')
    expect(html).toContain('Frequently asked questions')
    for (const question of [
      'Is it free?',
      'Do I need an account?',
      'Where does the data come from?',
      'Can I embed it on my site?',
      'Is there a Firefox extension?',
    ]) {
      expect(html).toContain(question)
    }
    expect(FAQ_ITEMS.length).toBeGreaterThanOrEqual(4)
    expect(FAQ_ITEMS.length).toBeLessThanOrEqual(6)
    expect(html).toContain('href="/"')
    expect(html).toContain('href="/alternatives"')
  })

  test('embeds valid FAQPage JSON-LD', () => {
    const raw = extractFaqLd(html)
    const parsed = JSON.parse(raw)
    expect(parsed['@context']).toBe('https://schema.org')
    expect(parsed['@type']).toBe('FAQPage')
    expect(Array.isArray(parsed.mainEntity)).toBe(true)
    expect(parsed.mainEntity.length).toBe(FAQ_ITEMS.length)
    for (const item of parsed.mainEntity) {
      expect(item['@type']).toBe('Question')
      expect(typeof item.name).toBe('string')
      expect(item.acceptedAnswer['@type']).toBe('Answer')
      expect(typeof item.acceptedAnswer.text).toBe('string')
      expect(item.acceptedAnswer.text.length).toBeGreaterThan(10)
    }
    expect(JSON.parse(serializeFaqJsonLd())).toEqual(buildFaqJsonLd())
  })

  test('is listed in the sitemap', () => {
    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: [],
      stories: [],
    })
    const entry = entries.find(
      (e) => e.url === 'https://neutralwire.org/free-ground-news-alternative',
    )
    expect(entry).toBeDefined()
    expect(entry?.priority).toBe(0.8)
  })
})

if (fs.existsSync(BUILT_PAGE)) {
  describe('built /free-ground-news-alternative page', () => {
    test('builds with FAQ block, valid FAQ JSON-LD, canonical and OG tags', () => {
      const html = fs.readFileSync(BUILT_PAGE, 'utf8')
      expect(html).toContain('data-faq-block')
      expect(html).toContain('Is it free?')
      expect(html).toContain('Is there a Firefox extension?')
      const parsed = JSON.parse(extractFaqLd(html))
      expect(parsed['@type']).toBe('FAQPage')
      expect(parsed.mainEntity.length).toBe(FAQ_ITEMS.length)
      expect(html).toMatch(
        /<link rel="canonical" href="https:\/\/neutralwire\.org\/free-ground-news-alternative\/?"/,
      )
      expect(html).toContain('property="og:title"')
      expect(html).toContain('property="og:description"')
      expect(html).toContain('property="og:url"')
    })

    test('home page footer links to the new page', () => {
      const home = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8')
      expect(home).toMatch(/href="\/free-ground-news-alternative\/?"/)
    })
  })
}
