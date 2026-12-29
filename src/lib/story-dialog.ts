import type { TopicArticle } from '@/lib/news-aggregator'
import { isEditionRoundupText, isUsefulSummary } from '@/lib/story-quality'
import { isTemplateSummary } from '@/lib/summary-sections'

/** Maximum lines shown for an article summary in the story dialog. */
export const ARTICLE_SUMMARY_CLAMP_LINES = 2

/** Show the full-text control only when the summary is likely clamped. */
export const ARTICLE_SUMMARY_FULL_TEXT_MIN = 100

/**
 * Pick the story's own summary for the top of the dialog.
 * Prefer the saved Neutral Summary, then a useful topic summary.
 * Empty, template and edition-roundup text is treated as absent.
 */
export function pickStoryDialogSummary(
  storedSummary: string | null | undefined,
  topicSummary: string | null | undefined,
): string {
  const stored = typeof storedSummary === 'string' ? storedSummary.trim() : ''
  if (stored && !isTemplateSummary(stored) && !isEditionRoundupText(stored)) {
    return stored
  }
  const topic = typeof topicSummary === 'string' ? topicSummary.trim() : ''
  if (
    isUsefulSummary(topic) &&
    !isTemplateSummary(topic) &&
    !isEditionRoundupText(topic)
  ) {
    return topic
  }
  return ''
}

/**
 * Return the article summary shown under a headline.
 * Empty text and edition-roundup text show nothing, matching /story/<id>/.
 */
export function getArticleSummaryText(description: string | null | undefined): string {
  const text = typeof description === 'string' ? description.trim() : ''
  if (!text || isEditionRoundupText(text)) return ''
  return text
}

/** True when an article summary needs a "Read full text" control. */
export function shouldOfferFullArticleSummary(text: string): boolean {
  return text.trim().length >= ARTICLE_SUMMARY_FULL_TEXT_MIN
}

/** Plain note shown when the article fetch fails. */
export function articleLoadNoticeText(articleCount: number): string {
  return articleCount > 0
    ? 'Could not load article summaries right now. Showing the headlines we have.'
    : 'Could not load article summaries right now. Please try again later.'
}

export interface DialogTopicInput {
  topicId: string
  title?: string
  summary?: string | null
  coverage?: number
  articles?: TopicArticle['articles']
}

export type DialogFetch = (input: string) => Promise<Response>

export interface DialogStoryLoadResult {
  topic: TopicArticle | null
  summary: string
  failed: boolean
}

function needsArticles(topic: DialogTopicInput): boolean {
  const count = Array.isArray(topic.articles) ? topic.articles.length : 0
  return count === 0 || ((topic.coverage ?? 0) > 0 && count < (topic.coverage ?? 0))
}

function topicHasArticles(topic: TopicArticle | null): boolean {
  return Boolean(topic && Array.isArray(topic.articles) && topic.articles.length > 0)
}

/**
 * Load one story's articles and saved summary on demand.
 * Falls back to the static room JSON when the story file has no articles.
 * Never throws; fetch failures return `failed: true`.
 */
export async function loadStoryForDialog(
  topic: DialogTopicInput,
  fetchImpl: DialogFetch = (input) => globalThis.fetch(input),
  countryCode = '',
): Promise<DialogStoryLoadResult> {
  const wantsArticles = needsArticles(topic)
  let storyTopic: TopicArticle | null = null
  let storedSummary: string | null = null
  let storyFailed = false

  try {
    const res = await fetchImpl(`/data/stories/${encodeURIComponent(topic.topicId)}.json`)
    if (!res.ok) throw new Error(`story ${res.status}`)
    const raw = (await res.json()) as {
      topic?: TopicArticle
      storedSummary?: unknown
    } | null
    if (raw?.topic && typeof raw.topic === 'object') {
      storyTopic = raw.topic
      storedSummary = typeof raw.storedSummary === 'string' ? raw.storedSummary : null
    } else {
      storyFailed = true
    }
  } catch {
    storyFailed = true
  }

  let fullTopic: TopicArticle | null = topicHasArticles(storyTopic) ? storyTopic : null

  if (!fullTopic && wantsArticles) {
    const newsCats = [
      'top',
      'relevant',
      'world',
      'politics',
      'business',
      'technology',
      'science',
      'health',
      'sports',
    ]
    const cc = countryCode || 'GB'
    for (const cat of newsCats) {
      try {
        const staticRoom =
          cat === 'relevant' || cat === 'mycountry'
            ? `/data/news/${cat}__${cc}.json`
            : `/data/news/${cat}.json`
        const newsRes = await fetchImpl(staticRoom)
        if (!newsRes.ok) continue
        const newsData = (await newsRes.json()) as { topics?: TopicArticle[] }
        const found = (newsData.topics || []).find((t) => t.topicId === topic.topicId)
        if (topicHasArticles(found || null)) {
          fullTopic = found || null
          break
        }
      } catch {
        // Try the next room.
      }
    }
  }

  const summary = pickStoryDialogSummary(storedSummary, storyTopic?.summary || topic.summary)
  const haveArticles = Boolean(fullTopic)
  const failed = (storyFailed && !haveArticles) || (wantsArticles && !haveArticles)

  return { topic: fullTopic, summary, failed }
}
