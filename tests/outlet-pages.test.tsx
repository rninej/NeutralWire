/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import OutletPage, {
  OutletPageView,
  generateMetadata,
  generateStaticParams,
} from '../src/app/outlet/[slug]/page'
import { NEWS_SOURCES } from '../src/lib/news-sources'
import {
  buildOutletPageData,
  buildOutletStoryList,
  getOutletBySlug,
} from '../src/lib/outlet-pages'
import { buildOutletSlugLookup, buildOutletSlugs, slugifyOutletName } from '../src/lib/outlet-slugs'
import { buildSitemapEntries } from '../src/lib/sitemap-entries'

const GUARDIAN = { id: 'theguardian', name: 'The Guardian', rating: 'left', homepage: 'https://www.theguardian.com' }

const STORIES = [
  { id: 's1', title: 'Older Guardian story', latestSeen: 1000, outlets: [{ id: 'theguardian', name: 'The Guardian' }] },
  { id: 's2', title: 'Newest Guardian story', latestSeen: 3000, outlets: [{ id: 'theguardian', name: 'The Guardian' }, { id: 'theguardian', name: 'The Guardian' }] },
  { id: 's2', title: 'Duplicate Guardian story', latestSeen: 3000, outlets: [{ id: 'theguardian', name: 'The Guardian' }] },
  { id: 's3', title: 'Middle Guardian story', latestSeen: 2000, outlets: [{ id: 'theguardian', name: 'The Guardian' }] },
  { id: 's4', title: 'Story without date', latestSeen: 0, outlets: [{ id: 'theguardian', name: 'The Guardian' }] },
  { id: 's5', title: 'BBC only story', latestSeen: 4000, outlets: [{ id: 'bbc', name: 'BBC News' }] },
]

describe('outlet slugs', () => {
  test('all 96 outlets have unique, readable slugs', () => {
    const slugs = [...buildOutletSlugs(NEWS_SOURCES).values()]
    expect(slugs.length).toBe(96)
    expect(new Set(slugs).size).toBe(96)
    for (const slug of slugs) {
      expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    }
    expect(slugifyOutletName('BBC News')).toBe('bbc-news')
    expect(slugifyOutletName('The New York Times')).toBe('the-new-york-times')
    expect(slugs).toContain('bbc-news')
    expect(slugs).toContain('the-new-york-times')
    expect(slugs).toContain('the-guardian')
  })

  test('duplicate outlet names still get different slugs', () => {
    const slugs = buildOutletSlugs([
      { id: 'commondreams', name: 'Common Dreams' },
      { id: 'common-dreams', name: 'Common Dreams' },
    ])
    expect(slugs.get('common-dreams')).toBe('common-dreams')
    expect(slugs.get('commondreams')).toBe('common-dreams-2')
  })

  test('lookup finds an outlet by id, name and slug', () => {
    const lookup = buildOutletSlugLookup(NEWS_SOURCES)
    expect(lookup.byId.get('bbc')).toBe('bbc-news')
    expect(lookup.byName.get('bbc news')).toBe('bbc-news')
    expect(lookup.bySlug.get('bbc-news')?.id).toBe('bbc')
  })
})

describe('buildOutletStoryList', () => {
  test('dedupes stories, sorts newest first and keeps the most recent 20', () => {
    const many = Array.from({ length: 25 }, (_, i) => ({
      id: `story-${i}`,
      title: `Story ${i}`,
      latestSeen: 1000 + i,
      outlets: [{ id: 'theguardian', name: 'The Guardian' }],
    }))
    const list = buildOutletStoryList(GUARDIAN, many)
    expect(list.storyCount).toBe(25)
    expect(list.recentStories.length).toBe(20)
    expect(list.recentStories[0].id).toBe('story-24')
    expect(list.recentStories[19].id).toBe('story-5')
  })

  test('handles duplicates, missing dates and other outlets', () => {
    const list = buildOutletStoryList(GUARDIAN, STORIES)
    expect(list.storyCount).toBe(4)
    expect(list.recentStories.map((s) => s.id)).toEqual(['s2', 's3', 's1', 's4'])
    expect(list.recentStories[3].latestSeen).toBeNull()
  })

  test('keeps missing story snapshot plain', () => {
    const list = buildOutletStoryList(GUARDIAN, undefined)
    expect(list.storyCount).toBeNull()
    expect(list.recentStories).toEqual([])
    expect(list.hasStoryCounts).toBe(false)
  })
})

describe('/outlet/[slug] page', () => {
  const data = buildOutletPageData([GUARDIAN], STORIES, 'the-guardian')!
  const html = renderToStaticMarkup(<OutletPageView data={data} />)

  test('renders name, label, count and linked stories', () => {
    expect(html).toContain('The Guardian')
    expect(html).toContain('Left')
    expect(html).toContain(
      'The Guardian is labelled Left by NeutralWire. It has 4 stories in our data, showing the most recent 20.',
    )
    expect(html).toContain('Newest Guardian story')
    expect(html).toContain('href="/story/s2"')
    expect(html).toContain('href="/outlets"')
    expect(html).toContain('href="https://www.theguardian.com"')
    expect(html).not.toContain('http://localhost')
  })

  test('generateMetadata builds title and description for the bias search intent', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ slug: 'the-guardian' }) })
    expect(String(meta.title)).toBe(
      'Is The Guardian left, centre or right? Coverage data — NeutralWire',
    )
    expect(String(meta.description)).toContain('The Guardian is labelled Left')
    expect(String(meta.description)).toContain('Country: UK')
    expect(String(meta.description)).toMatch(/We counted \d+ stories for The Guardian\./)
    expect(meta.alternates?.canonical).toBe('/outlet/the-guardian')
  })

  test('builds a static param for each known outlet slug', () => {
    const params = generateStaticParams()
    expect(params.length).toBe(96)
    expect(params.some((p) => p.slug === 'bbc-news')).toBe(true)
    expect(params.some((p) => p.slug === 'the-new-york-times')).toBe(true)
  })

  test('find by slug returns null for an unknown slug', () => {
    expect(getOutletBySlug([GUARDIAN], 'not-an-outlet')).toBeNull()
  })

  test('default page export is a function for Next static export', () => {
    expect(typeof OutletPage).toBe('function')
  })

  test('sitemap includes outlet pages', () => {
    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: [],
      stories: [],
      outlets: [{ slug: 'bbc-news' }, { slug: 'the-new-york-times' }, { slug: 'bbc-news' }],
    })
    const urls = entries.map((e) => e.url).filter((u) => u.includes('/outlet/'))
    expect(urls).toEqual([
      'https://neutralwire.org/outlet/bbc-news',
      'https://neutralwire.org/outlet/the-new-york-times',
    ])
  })
})
