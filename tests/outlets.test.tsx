/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import OutletsPage, { metadata } from '../src/app/outlets/page'
import { buildOutletDirectory } from '../src/lib/outlets-directory'
import { buildSitemapEntries } from '../src/lib/sitemap-entries'

const OUTLETS = [
  { id: 'guardian', name: 'The Guardian', homepage: 'https://www.theguardian.com', rating: 'left' },
  { id: 'bbc', name: 'BBC News', homepage: 'https://www.bbc.com/news', rating: 'center' },
  { id: 'mail', name: 'Daily Mail', homepage: 'https://www.dailymail.co.uk', rating: 'right' },
  { id: 'cnn', name: 'CNN', homepage: 'https://www.cnn.com', rating: 'left' },
  { id: 'bbc', name: 'Duplicate BBC', homepage: 'https://example.com', rating: 'right' },
  { id: 'unknown', name: 'No rating', homepage: '', rating: 'far-left' },
]

const STORIES = [
  { outlets: [{ id: 'guardian', name: 'The Guardian' }, { id: 'bbc', name: 'BBC News' }] },
  { outlets: [{ id: 'guardian', name: 'The Guardian' }, { id: 'guardian', name: 'The Guardian' }] },
  { outlets: [{ id: 'mail', name: 'Daily Mail' }] },
  { outlets: [{ id: 'some-unknown-blog', name: 'Unknown Blog' }] },
]

describe('buildOutletDirectory', () => {
  test('groups each outlet into one section only', () => {
    const directory = buildOutletDirectory({ outlets: OUTLETS, stories: STORIES })
    const allIds = directory.sections.flatMap((s) => s.outlets.map((o) => o.id))
    expect(allIds.length).toBe(new Set(allIds).size)
    expect(allIds.sort()).toEqual(['bbc', 'cnn', 'guardian', 'mail'])
    expect(directory.sections.map((s) => s.leaning)).toEqual(['left', 'center', 'right'])
    expect(directory.totalOutlets).toBe(4)
    expect(directory.split).toEqual({ left: 2, center: 1, right: 1 })
  })

  test('sorts each section by story count, biggest first, then name', () => {
    const directory = buildOutletDirectory({ outlets: OUTLETS, stories: STORIES })
    const left = directory.sections.find((s) => s.leaning === 'left')!
    expect(left.outlets.map((o) => o.name)).toEqual(['The Guardian', 'CNN'])
    expect(left.outlets.map((o) => o.storyCount)).toEqual([2, 0])
    const center = directory.sections.find((s) => s.leaning === 'center')!
    expect(center.outlets[0]).toMatchObject({ name: 'BBC News', storyCount: 1 })
  })

  test('counts each outlet once per story and ignores untracked outlets', () => {
    const directory = buildOutletDirectory({ outlets: OUTLETS, stories: STORIES })
    const guardian = directory.sections.flatMap((s) => s.outlets).find((o) => o.id === 'guardian')!
    expect(guardian.storyCount).toBe(2)
    expect(directory.hasStoryCounts).toBe(true)
    expect(directory.storyTotal).toBe(4)
  })

  test('keeps missing story snapshot plain instead of inventing zero counts', () => {
    const directory = buildOutletDirectory({ outlets: OUTLETS })
    expect(directory.hasStoryCounts).toBe(false)
    expect(directory.storyTotal).toBeNull()
    for (const outlet of directory.sections.flatMap((s) => s.outlets)) {
      expect(outlet.storyCount).toBeNull()
    }
  })

  test('keeps an outlet with no homepage without inventing a link', () => {
    const directory = buildOutletDirectory({
      outlets: [{ id: 'x', name: 'No Site', homepage: '', rating: 'left' }],
      stories: [],
    })
    const outlet = directory.sections[0].outlets[0]
    expect(outlet.homepage).toBe('')
    expect(outlet.storyCount).toBe(0)
  })
})

describe('/outlets page', () => {
  const html = renderToStaticMarkup(<OutletsPage />)

  test('has a clear title, description and canonical URL', () => {
    expect(String(metadata.title)).toContain('left, centre and right')
    expect(String(metadata.description)).toContain('story count')
    expect(metadata.alternates?.canonical).toBe('/outlets')
  })

  test('renders all three sections and at least one known outlet', () => {
    expect(html).toContain('id="outlets-left"')
    expect(html).toContain('id="outlets-center"')
    expect(html).toContain('id="outlets-right"')
    expect(html).toContain('The Guardian')
    expect(html).toContain('BBC News')
    expect(html).toContain('96')
  })

  test('outlet links point to internal outlet pages', () => {
    expect(html).toContain('href="/outlet/bbc-news"')
    expect(html).toContain('href="/outlet/the-guardian"')
    expect(html).toContain('href="/outlet/the-new-york-times"')
    // The outbound website link stays as a small secondary link.
    expect(html).toContain('href="https://www.bbc.com/news"')
  })

  test('is listed in the sitemap', () => {
    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: [],
      stories: [],
    })
    const entry = entries.find((e) => e.url === 'https://neutralwire.org/outlets')
    expect(entry).toBeDefined()
  })
})
