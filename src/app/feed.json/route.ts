import { NextResponse } from 'next/server'
import { readStaticJson } from '@/lib/static-data'
import type { TopicArticle } from '@/lib/news-aggregator'
import { SITE_URL, SITE_NAME } from '@/lib/site'

/**
 * ── JSON Feed 1.1 — the top wire ──
 *
 * Same source and item ids (topicId) as /feed.xml and /story/<id>.
 * Static ISR like the RSS route: one cacheable Firebase room read per
 * 1-hour regeneration (Dec 26 CPU diet), served from the CDN without a
 * server function.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-static'
export const revalidate = false

const MAX_ITEMS = 30

interface FeedItem {
  id: string
  url: string
  title: string
  content_text: string
  date_modified: string
  tags?: string[]
}

export async function GET() {
  const items: FeedItem[] = []
  let updatedAt = Date.now()

  try {
    const payload = readStaticJson<{ fetchedAt?: string; updatedAt?: number; topics?: TopicArticle[] }>('news/top.json')
    updatedAt = payload?.updatedAt || (payload?.fetchedAt ? Date.parse(payload.fetchedAt) || updatedAt : updatedAt)
    const topics = (payload?.topics || []).slice(0, MAX_ITEMS)

    for (const t of topics) {
      if (!t?.topicId || !t.title) continue
      const link = `${SITE_URL}/story/${encodeURIComponent(t.topicId)}`
      const desc = t.summary
        ? `${t.summary} — compared across ${t.articles?.length || 0} outlets, left to right.`
        : `How ${t.articles?.length || 'multiple'} outlets across the political spectrum cover this story.`
      const date = t.latestSeen || t.firstSeen || updatedAt
      items.push({
        id: t.topicId,
        url: link,
        title: t.title,
        content_text: desc,
        date_modified: new Date(date).toISOString(),
      })
    }
  } catch {
    // Firebase hiccup → still emit a valid (empty) feed below.
  }

  const feed = {
    version: 'https://jsonfeed.org/version/1.1',
    title: SITE_NAME,
    home_page_url: SITE_URL,
    feed_url: `${SITE_URL}/feed.json`,
    description:
      'How left, centre and right outlets cover the SAME story — side by side.',
    language: 'en',
    items,
  }

  return new NextResponse(JSON.stringify(feed), {
    headers: {
      'Content-Type': 'application/feed+json; charset=utf-8',
      ETag: `"nw-jsonfeed-${updatedAt}"`,
    },
  })
}
