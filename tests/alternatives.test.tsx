/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import AlternativesPage, { metadata } from '../src/app/alternatives/page'
import { buildSitemapEntries } from '../src/lib/sitemap-entries'
import { parseNewsSources } from '../src/lib/open-data-core.mjs'

describe('/alternatives page', () => {
  const html = renderToStaticMarkup(<AlternativesPage />)

  test('has the search title and description', () => {
    expect(String(metadata.title)).toContain(
      'Free Ground News alternative that shows left, centre and right coverage',
    )
    expect(String(metadata.description)).toContain('left, centre and right')
    expect(metadata.alternates?.canonical).toBe('/alternatives')
  })

  test('renders the comparison table for all four tools', () => {
    expect(html).toContain('NeutralWire')
    expect(html).toContain('Ground News')
    expect(html).toContain('AllSides')
    expect(html).toContain('Memeorandum')
    for (const heading of [
      'Price',
      'Account needed',
      'Open source',
      'Outlets covered',
      'Left / centre / right labels',
      'Where it is stronger',
    ]) {
      expect(html).toContain(heading)
    }
    expect(html).toContain('96 outlets')
    expect(html).toContain('up to 2,000 recent stories')
    expect(html).toContain('Yes, MIT licence')
    expect(html).toContain('Facts checked December 2026')
  })

  test('links to the repository and the extension', () => {
    expect(html).toContain('https://github.com/rninej/NeutralWire')
    expect(html).toContain('href="/extension"')
  })

  test('the 96 outlet claim matches the repository outlet list', () => {
    const sourceText = fs.readFileSync(
      path.join(process.cwd(), 'src', 'lib', 'news-sources.ts'),
      'utf8',
    )
    const outlets = parseNewsSources(sourceText)
    const uniqueIds = new Set(outlets.map((o: { id: string }) => o.id))
    expect(uniqueIds.size).toBe(96)
  })

  test('is listed in the sitemap', () => {
    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: [],
      stories: [],
    })
    const entry = entries.find((e) => e.url === 'https://neutralwire.org/alternatives')
    expect(entry).toBeDefined()
    expect(entry?.priority).toBe(0.8)
  })
})
