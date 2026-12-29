/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  articleLoadNoticeText,
  getArticleSummaryText,
  loadStoryForDialog,
  pickStoryDialogSummary,
  shouldOfferFullArticleSummary,
  type DialogTopicInput,
} from '../src/lib/story-dialog'
import { ArticleSummary, StoryDialogSummary } from '../src/components/topic-detail'

const SUMMARY =
  '**The Big Picture**\n\nSingapore prosecutors charged Megaspeed over an alleged scheme to move Nvidia servers worth $161.84 million.'

function topic(overrides: Partial<DialogTopicInput> = {}): DialogTopicInput {
  return {
    topicId: 'story-one',
    title: 'Megaspeed charged in Singapore',
    summary: 'Singapore prosecutors charged Megaspeed over an alleged scheme to move Nvidia servers.',
    coverage: 2,
    articles: [],
    ...overrides,
  }
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function feedArticle(overrides: Record<string, unknown> = {}) {
  return {
    id: 'a1',
    title: 'Megaspeed charged',
    link: 'https://example.com/story',
    description: 'A real article summary.',
    pubDate: '2026-12-29T00:00:00Z',
    iso: 1,
    imageUrl: null,
    sourceId: 'cnbc',
    sourceName: 'CNBC',
    sourceHomepage: 'https://example.com',
    leaning: 'center' as const,
    country: 'US',
    category: 'top',
    ...overrides,
  }
}

describe('story dialog summaries', () => {
  test('prefers the saved story summary and falls back to a useful topic summary', () => {
    expect(pickStoryDialogSummary(SUMMARY, 'Topic summary that is long enough to use here.')).toBe(
      SUMMARY,
    )
    expect(
      pickStoryDialogSummary(
        null,
        'Topic summary that is long enough to use here for this story.',
      ),
    ).toBe('Topic summary that is long enough to use here for this story.')
    expect(pickStoryDialogSummary('', 'short')).toBe('')
  })

  test('ignores template and edition roundup story summaries', () => {
    expect(pickStoryDialogSummary('Something indicating significant public interest here.', 'short')).toBe(
      '',
    )
    expect(
      pickStoryDialogSummary(null, 'Also in this edition: another story and another story here.'),
    ).toBe('')
  })

  test('keeps a real article summary and hides empty or roundup text', () => {
    const description =
      'Megaspeed was charged with conspiring to transfer 576 Nvidia-powered servers worth $161.84 million that prosecutors allege were proceeds of crime.'
    expect(getArticleSummaryText(description)).toBe(description)
    expect(getArticleSummaryText('   ')).toBe('')
    expect(getArticleSummaryText(null)).toBe('')
    expect(getArticleSummaryText('Also in this edition: other stories from around the world.')).toBe('')
    expect(shouldOfferFullArticleSummary(description)).toBe(true)
    expect(shouldOfferFullArticleSummary('Short summary.')).toBe(false)
  })

  test('loads a story file with articles and saved summary on demand', async () => {
    const calls: string[] = []
    const result = await loadStoryForDialog(topic(), async (input) => {
      calls.push(String(input))
      return jsonResponse({
        topic: {
          ...topic(),
          articles: [feedArticle()],
        },
        storedSummary: SUMMARY,
      })
    })
    expect(calls).toEqual(['/data/stories/story-one.json'])
    expect(result.failed).toBe(false)
    expect(result.summary).toBe(SUMMARY)
    expect(result.topic?.articles[0].title).toBe('Megaspeed charged')
  })

  test('does not throw when the story fetch fails and keeps the original headlines', async () => {
    const existing = topic({
      coverage: 2,
      articles: [
        feedArticle({
          id: 'existing-1',
          title: 'Existing headline stays',
          description: '',
          sourceName: 'BBC News',
        }),
      ],
    })
    const result = await loadStoryForDialog(existing, async () => {
      throw new Error('network down')
    })
    expect(result.failed).toBe(true)
    expect(result.topic).toBeNull()
    expect(result.summary).toBe(existing.summary || '')
    expect(result.topic === null ? existing.articles?.[0].title : '').toBe('Existing headline stays')
    expect(articleLoadNoticeText(1)).toContain('Could not load article summaries')
  })

  test('uses the plain failure note when there are no headlines', () => {
    expect(articleLoadNoticeText(0)).toContain('Please try again')
    expect(articleLoadNoticeText(3)).toContain('Showing the headlines we have')
  })

  test('dialog article summary renders under the headline, clamped with a full-text control', () => {
    const long =
      'Megaspeed was charged with conspiring to transfer 576 Nvidia-powered servers worth $161.84 million that prosecutors allege were proceeds of crime.'
    const html = renderToStaticMarkup(<ArticleSummary description={long} />)
    expect(html).toContain('data-article-summary')
    expect(html).toContain('line-clamp-2')
    expect(html).toContain(long)
    expect(html).toContain('Read full text')
  })

  test('dialog article summary shows nothing extra when empty or a roundup', () => {
    expect(renderToStaticMarkup(<ArticleSummary description="" />)).toBe('')
    expect(renderToStaticMarkup(<ArticleSummary description="   " />)).toBe('')
    expect(
      renderToStaticMarkup(<ArticleSummary description="Also in this edition: another story." />),
    ).toBe('')
  })

  test('dialog story summary renders at the top and hides when empty', () => {
    const html = renderToStaticMarkup(
      <StoryDialogSummary summary={SUMMARY} onAskAi={() => {}} />,
    )
    expect(html).toContain('data-story-summary')
    expect(html).toContain('Neutral Summary')
    expect(html).toContain('The Big Picture')
    expect(renderToStaticMarkup(<StoryDialogSummary summary="" onAskAi={() => {}} />)).toBe('')
  })
})
