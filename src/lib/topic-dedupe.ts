/**
 * topic-dedupe.ts — remove duplicate outlet articles from a topic.
 *
 * Duplicate rows reached live feeds when two feeds from the same outlet
 * carried the same story (the same Hill URL appeared twice in one topic).
 * This module is pure and shared by server reads, story pages and the
 * client so every surface shows the same outlet list once.
 */

import type { TopicArticle, FeedArticle } from '@/lib/news-aggregator'
import { filterArticlesByFit } from '@/lib/story-fit'

/** Normalize a link for comparison: same host + path, no tracking query. */
export function normalizeArticleLink(link: string | null | undefined): string {
  if (!link || typeof link !== 'string') return ''
  try {
    const u = new URL(link.trim())
    const host = u.hostname.toLowerCase().replace(/^www\./, '')
    const path = u.pathname.replace(/\/+$/, '')
    return `${host}${path}`.toLowerCase()
  } catch {
    // Not a valid URL — strip query/hash and trailing slashes.
    return link.split(/[?#]/)[0].replace(/\/+$/, '').trim().toLowerCase()
  }
}

function normalizeText(s: string | null | undefined): string {
  return (s || '').toLowerCase().replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Dedupe article rows by normalized link, then by outlet + title. */
export function dedupeArticles<T extends FeedArticle>(articles: T[]): T[] {
  if (!Array.isArray(articles) || articles.length < 2) return articles
  const seenLinks = new Set<string>()
  const seenRows = new Set<string>()
  const out: T[] = []
  for (const a of articles) {
    if (!a || typeof a !== 'object') continue
    const link = normalizeArticleLink(a.link)
    if (link && seenLinks.has(link)) continue
    const rowKey = `${a.sourceId || a.sourceName || ''}|${normalizeText(a.title)}`
    const hasRowKey = rowKey !== '|'
    if (hasRowKey && seenRows.has(rowKey)) continue
    if (link) seenLinks.add(link)
    if (hasRowKey) seenRows.add(rowKey)
    out.push(a)
  }
  return out
}

/** Dedupe a topic's articles and keep its counts in step with the rows. */
export function dedupeTopic<T extends TopicArticle>(topic: T): T {
  if (!topic || typeof topic !== 'object') return topic
  const raw = Array.isArray(topic.articles) ? topic.articles : []
  const deduped = dedupeArticles(raw)
  const articles = filterArticlesByFit(topic.title || '', deduped).articles as T['articles']
  if (articles.length === raw.length) return topic
  let leanLeft = 0
  let leanCenter = 0
  let leanRight = 0
  for (const a of articles) {
    if (a.leaning === 'left') leanLeft++
    else if (a.leaning === 'center') leanCenter++
    else if (a.leaning === 'right') leanRight++
  }
  return {
    ...topic,
    articles,
    coverage: articles.length,
    leanLeft,
    leanCenter,
    leanRight,
  }
}
