/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  OutletPageView,
  generateMetadata,
} from '../src/app/outlet/[slug]/page'
import {
  buildOutletEvidence,
  buildOutletFaq,
  buildOutletPageData,
  getOutletBySlug,
  OUTLET_EVIDENCE_PARTNER_THRESHOLD,
} from '../src/lib/outlet-pages'
import { buildOutletSlugs } from '../src/lib/outlet-slugs'
import { STORY_PAGE_LIMIT } from '../src/lib/story-pages'
import type { ComparePair } from '../src/lib/compare-pages'

const OUTLETS = [
  { id: 'bbc', name: 'BBC News', rating: 'center', country: 'UK', homepage: 'https://www.bbc.co.uk' },
  { id: 'theguardian', name: 'The Guardian', rating: 'left', country: 'UK', homepage: 'https://www.theguardian.com' },
  { id: 'foxnews', name: 'Fox News', rating: 'right', country: 'US', homepage: 'https://www.foxnews.com' },
  { id: 'cnn', name: 'CNN', rating: 'left', country: 'US', homepage: 'https://www.cnn.com' },
]

function story(id: string, ids: string[], latestSeen = 1000) {
  return {
    id,
    title: `Story ${id}`,
    latestSeen,
    outlets: ids.map((outletId) => {
      const outlet = OUTLETS.find((item) => item.id === outletId)!
      return { id: outlet.id, name: outlet.name }
    }),
  }
}

const STORIES = [
  story('s1', ['bbc', 'theguardian', 'foxnews'], 5000),
  story('s2', ['bbc', 'theguardian', 'theguardian'], 4000),
  story('s3', ['bbc', 'foxnews'], 3000),
  story('s4', ['bbc'], 2000),
]

describe('outlet evidence builder', () => {
  test('counts stories, partner lean shares and the 10-story partner threshold', () => {
    const evidence = buildOutletEvidence(OUTLETS, STORIES, { id: 'bbc', name: 'BBC News' })
    expect(evidence.storyCount).toBe(4)
    expect(evidence.latestSeen).toBe(5000)
    expect(evidence.partnerLeans.left).toEqual({ storyCount: 2, sharePercent: 50 })
    expect(evidence.partnerLeans.center).toEqual({ storyCount: 0, sharePercent: 0 })
    expect(evidence.partnerLeans.right).toEqual({ storyCount: 2, sharePercent: 50 })
    expect(evidence.tenPlusPartners).toBe(0)
    expect(OUTLET_EVIDENCE_PARTNER_THRESHOLD).toBe(10)

    const many = [
      ...Array.from({ length: 10 }, (_, i) => story(`left-${i}`, ['bbc', 'theguardian'])),
      ...Array.from({ length: 9 }, (_, i) => story(`right-${i}`, ['bbc', 'foxnews'])),
    ]
    const threshold = buildOutletEvidence(OUTLETS, many, { id: 'bbc', name: 'BBC News' })
    expect(threshold.storyCount).toBe(19)
    expect(threshold.tenPlusPartners).toBe(1)
    expect(threshold.partnerLeans.left).toEqual({ storyCount: 10, sharePercent: 53 })
    expect(threshold.partnerLeans.right).toEqual({ storyCount: 9, sharePercent: 47 })
  })

  test('handles zero-story outlets without inventing shares', () => {
    const evidence = buildOutletEvidence(OUTLETS, [story('s1', ['foxnews'])], {
      id: 'bbc',
      name: 'BBC News',
    })
    expect(evidence.storyCount).toBe(0)
    expect(evidence.latestSeen).toBeNull()
    expect(evidence.tenPlusPartners).toBe(0)
    expect(evidence.partnerLeans).toEqual({
      left: { storyCount: 0, sharePercent: 0 },
      center: { storyCount: 0, sharePercent: 0 },
      right: { storyCount: 0, sharePercent: 0 },
    })
  })
})

describe('outlet FAQ and page view', () => {
  const data = buildOutletPageData(OUTLETS, STORIES, 'bbc-news')!
  const faq = buildOutletFaq(data)

  test('FAQ has three plain answers shared with the FAQPage JSON-LD', () => {
    expect(faq).toHaveLength(3)
    expect(faq.map((item) => item.question)).toEqual([
      'What does the lean label mean here?',
      'How is the label decided?',
      'Where do the numbers on this page come from?',
    ])
    expect(faq[0].answer).toContain('BBC News has the label Centre')
    expect(faq[1].answer).toContain('src/lib/news-sources.ts')
    expect(faq[1].answer).not.toMatch(/rated by experts/i)
    expect(faq[2].answer).toContain('newest 4 stories')
    expect(faq[2].answer).toContain('counted 4 stories for BBC News')

    const pairs: ComparePair[] = Array.from({ length: 7 }, (_, i) => ({
      key: `bbc-news-vs-pair-${i}`,
      a: { id: 'bbc', name: 'BBC News', slug: 'bbc-news', leading: 'center' },
      b: { id: `p${i}`, name: `Pair ${i}`, slug: `pair-${i}`, leading: 'right' },
      sharedCount: 100 - i,
      sharedStories: [],
    })) as unknown as ComparePair[]
    const html = renderToStaticMarkup(
      <OutletPageView data={data} comparePairs={pairs} reportDate="2026-12-29" />,
    )
    expect(html).toContain('data-outlet-evidence')
    expect(html).toContain('data-evidence-stories="4"')
    expect(html).toContain('data-evidence-lean="left" data-evidence-lean-stories="2" data-evidence-lean-percent="50"')
    expect(html).toContain('data-evidence-lean="center" data-evidence-lean-stories="0" data-evidence-lean-percent="0"')
    expect(html).toContain('data-evidence-lean="right" data-evidence-lean-stories="2" data-evidence-lean-percent="50"')
    expect(html).toContain('data-evidence-ten-partners="0"')
    expect(html).toContain('data-evidence-ten-partner-count')
    expect(html).toContain('The evidence')
    expect(html).toContain('Frequently asked questions')
    for (const item of faq) {
      expect(html).toContain(item.question)
      expect(html).toContain(item.answer)
    }
    const jsonLdMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)
    expect(jsonLdMatch).not.toBeNull()
    const jsonLd = JSON.parse(jsonLdMatch![1])
    expect(jsonLd['@type']).toBe('FAQPage')
    expect(jsonLd.mainEntity).toHaveLength(3)
    expect(jsonLd.mainEntity.map((item: { name: string }) => item.name)).toEqual(
      faq.map((item) => item.question),
    )
    expect(jsonLd.mainEntity.map((item: { acceptedAnswer: { text: string } }) => item.acceptedAnswer.text)).toEqual(
      faq.map((item) => item.answer),
    )
    expect(html).toContain('data-outlet-report-link')
    expect(html).toContain('href="/reports/2026-12-29"')
    for (let i = 0; i < 5; i += 1) {
      expect(html).toContain(`href="/compare/bbc-news-vs-pair-${i}"`)
    }
    expect(html).not.toContain('href="/compare/bbc-news-vs-pair-5"')
    expect(html).not.toContain('self.__next_f')
    expect(html).not.toMatch(/<script[^>]+src="\/_next\/static\/[^"]+\.js/)
  })

  test('falls back to the reports archive and compare index when there is no report day or pair', () => {
    const html = renderToStaticMarkup(<OutletPageView data={data} />)
    expect(html).toContain('href="/reports"')
    expect(html).toContain('href="/compare"')
    expect(html).toContain('No compare pages for BBC News in this snapshot yet.')
  })

  test('generateMetadata title and description name the label, country and story count', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ slug: 'bbc-news' }) })
    expect(String(meta.title)).toBe(
      'Is BBC News left, centre or right? Coverage data — NeutralWire',
    )
    expect(String(meta.description)).toContain('BBC News is labelled Centre in NeutralWire data.')
    expect(String(meta.description)).toContain('Country: UK')
    expect(String(meta.description)).toMatch(/We counted \d+ stories for BBC News\./)
  })
})

const OUT = path.join(process.cwd(), 'out')
const OPEN_DATA_FILE = path.join(process.cwd(), 'public', 'data', 'open-data.json')
const STORY_PAGES_FILE = path.join(process.cwd(), 'public', 'data', 'story-pages.json')
const STORY_DIR = path.join(process.cwd(), 'public', 'data', 'stories')

interface RawOpenOutlet {
  id: string
  name: string
  rating: string
}

interface RawOpenStory {
  id: string
  latestSeen: number
  outlets?: { id?: string; name?: string }[]
}

if (fs.existsSync(OUT) && fs.existsSync(OPEN_DATA_FILE) && fs.existsSync(STORY_PAGES_FILE)) {
  describe('built outlet evidence against raw snapshot data', () => {
    const openData = JSON.parse(fs.readFileSync(OPEN_DATA_FILE, 'utf8')) as {
      outlets?: RawOpenOutlet[]
      stories?: RawOpenStory[]
    }
    const openOutlets = Array.isArray(openData.outlets) ? openData.outlets : []
    const openStories = Array.isArray(openData.stories) ? openData.stories : []
    const outletById = new Map(openOutlets.map((outlet) => [outlet.id.toLowerCase(), outlet]))
    const openStoryById = new Map(openStories.map((story) => [story.id, story]))
    const pageData = JSON.parse(fs.readFileSync(STORY_PAGES_FILE, 'utf8')) as {
      storyIds?: string[]
    }
    const builtIds = (pageData.storyIds ?? []).slice(0, STORY_PAGE_LIMIT)
    const sampleSlugs = ['bbc-news', 'daily-mail', 'the-guardian']

    function rawEvidenceFor(slug: string) {
      const outlet = getOutletBySlug(
        openOutlets.map((item) => ({
          id: item.id,
          name: item.name,
          rating: item.rating,
          country: '',
          homepage: '',
        })),
        slug,
      )
      expect(outlet).not.toBeNull()
      const outletId = outlet!.id.toLowerCase()
      const ids = new Set<string>()
      const shared = new Map<string, number>()
      const storyLeans = { left: 0, center: 0, right: 0 }
      let storyCount = 0
      let latestSeen: number | null = null

      for (const storyId of builtIds) {
        const file = path.join(STORY_DIR, `${storyId}.json`)
        if (!fs.existsSync(file)) continue
        const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as {
          topic?: { articles?: { sourceId?: string }[] }
        }
        const articles = Array.isArray(raw.topic?.articles) ? raw.topic.articles : []
        const sourceIds = new Set(
          articles
            .map((article) => (typeof article.sourceId === 'string' ? article.sourceId.toLowerCase() : ''))
            .filter(Boolean),
        )
        if (!sourceIds.has(outletId)) continue
        storyCount += 1
        const openStory = openStoryById.get(storyId)
        if (openStory && typeof openStory.latestSeen === 'number') {
          latestSeen = latestSeen === null ? openStory.latestSeen : Math.max(latestSeen, openStory.latestSeen)
        }
        const leans = new Set<string>()
        for (const sourceId of sourceIds) {
          if (sourceId === outletId) continue
          const partner = outletById.get(sourceId)
          if (!partner) continue
          const rating = partner.rating === 'centre' ? 'center' : partner.rating
          if (rating !== 'left' && rating !== 'center' && rating !== 'right') continue
          ids.add(sourceId)
          shared.set(sourceId, (shared.get(sourceId) || 0) + 1)
          leans.add(rating)
        }
        for (const lean of leans as Set<'left' | 'center' | 'right'>) storyLeans[lean] += 1
      }

      const percent = (count: number) => (storyCount > 0 ? Math.round((count / storyCount) * 100) : 0)
      return {
        storyCount,
        latestSeen,
        tenPlusPartners: [...shared.values()].filter((count) => count >= 10).length,
        partnerLeans: {
          left: { storyCount: storyLeans.left, sharePercent: percent(storyLeans.left) },
          center: { storyCount: storyLeans.center, sharePercent: percent(storyLeans.center) },
          right: { storyCount: storyLeans.right, sharePercent: percent(storyLeans.right) },
        },
      }
    }

    for (const slug of sampleSlugs) {
      test(`built page matches raw data for ${slug}`, () => {
        const expected = rawEvidenceFor(slug)
        const file = path.join(OUT, 'outlet', slug, 'index.html')
        expect(fs.existsSync(file)).toBe(true)
        const html = fs.readFileSync(file, 'utf8')
        expect(html).toContain(`data-evidence-stories="${expected.storyCount}"`)
        expect(html).toContain(`data-evidence-ten-partners="${expected.tenPlusPartners}"`)
        for (const lean of ['left', 'center', 'right'] as const) {
          const row = expected.partnerLeans[lean]
          expect(html).toContain(
            `data-evidence-lean="${lean}" data-evidence-lean-stories="${row.storyCount}" data-evidence-lean-percent="${row.sharePercent}"`,
          )
        }
        expect(html).toContain('data-outlet-faq')
        expect(html).toContain('"@type":"FAQPage"')
        expect(html).toContain('data-outlet-report-link')
        expect(html.match(/data-compare-link=/g)?.length ?? 0).toBeLessThanOrEqual(5)
      })
    }

    test('all 96 built outlet pages have the new title, evidence, FAQ, JSON-LD and static HTML', () => {
      const slugs = [...buildOutletSlugs(openOutlets).values()]
      expect(slugs).toHaveLength(96)
      for (const slug of slugs) {
        const file = path.join(OUT, 'outlet', slug, 'index.html')
        expect(fs.existsSync(file)).toBe(true)
        const html = fs.readFileSync(file, 'utf8')
        expect(html).toContain('left, centre or right? Coverage data — NeutralWire')
        expect(html).toContain('data-outlet-evidence')
        expect(html).toContain('data-outlet-faq')
        expect(html).toContain('data-outlet-report-link')
        expect(html).toContain('data-outlet-compares')
        expect(html).toContain('"@type":"FAQPage"')
        expect(html).not.toContain('self.__next_f')
        expect(html).not.toMatch(/<script[^>]+src="\/_next\/static\/[^"]+\.js/)
      }
    })
  })
}
