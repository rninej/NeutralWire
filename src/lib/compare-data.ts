/**
 * compare-data.ts — build-time reader for the outlet comparison pages.
 *
 * Uses the same newest-story selection as the static story pages, then reads
 * each story file so both the pair counts and the side-by-side headlines come
 * from the same snapshot data. No request-time reads; cached per process.
 */

import { NEWS_SOURCES } from './news-sources'
import type { OpenDataSource } from './open-data-schema'
import { readStaticJson, readStaticStory, readStoryIndex } from './static-data'
import { selectNewestStoryPages, STORY_PAGE_LIMIT } from './story-pages'
import {
  buildComparePages,
  type CompareDataset,
  type CompareStoryInput,
} from './compare-pages'

let cached: CompareDataset | undefined

interface StoryArticleLike {
  sourceId?: unknown
  sourceName?: unknown
  title?: unknown
  link?: unknown
}

export function readCompareData(): CompareDataset {
  if (cached) return cached

  const openData = readStaticJson<OpenDataSource>('open-data.json')
  const rawOutlets =
    Array.isArray(openData?.outlets) && openData.outlets.length > 0
      ? openData.outlets
      : NEWS_SOURCES.map((source) => ({
          id: source.id,
          name: source.name,
          homepage: source.homepage,
          rating: source.leaning,
          country: source.country,
        }))

  const built = selectNewestStoryPages(readStoryIndex(), STORY_PAGE_LIMIT)
  const stories: CompareStoryInput[] = []

  for (const entry of built) {
    const story = readStaticStory(entry.id)
    const topic = story?.topic
    const title = typeof topic?.title === 'string' ? topic.title.trim() : ''
    if (!topic || !title) continue
    const rawArticles = (topic as { articles?: unknown }).articles
    const articles = Array.isArray(rawArticles) ? (rawArticles as StoryArticleLike[]) : []
    stories.push({
      id: entry.id,
      title,
      latestSeen: entry.latestSeen ?? topic.latestSeen ?? null,
      outlets: articles.map((article) => ({
        id: article.sourceId,
        name: article.sourceName,
        headline: article.title,
        url: article.link,
      })),
    })
  }

  cached = buildComparePages(rawOutlets, stories)
  return cached
}
