import { NextResponse } from 'next/server'
import { readStaticJson } from '@/lib/static-data'

export const dynamic = 'force-static'
export const revalidate = false

interface StaticRoom {
  category?: string
  country?: string
  countryName?: string
  topics?: unknown[]
  sourceCount?: number
  articleCount?: number
  updatedAt?: number
  fetchedAt?: string
}

/**
 * Static-host replacement for GET /api/news.
 *
 * The GitHub Pages build has no server runtime, so this route is written as
 * a static JSON file at build time from the refreshed snapshot. It returns
 * the shared top-news room (the same shape as the dynamic route's cached
 * response); interactive query variants (category/country/custom topics)
 * are served directly from /data/news/*.json by the client.
 */
export async function GET() {
  const room = readStaticJson<StaticRoom>('news/top.json')
  // The home feed only needs card metadata; per-story articles come from
  // /data/stories/<id>.json when a story is opened. Keep this response small.
  const topics = (Array.isArray(room?.topics) ? room!.topics : []).map((topic) => {
    if (!topic || typeof topic !== 'object') return topic
    const { articles: _articles, ...slim } = topic as Record<string, unknown>
    return slim
  })
  return NextResponse.json(
    {
      category: room?.category || 'top',
      country: room?.country || '',
      countryName: room?.countryName || '',
      topics,
      cached: true,
      fresh: true,
      refreshing: false,
      sourceCount: room?.sourceCount ?? 0,
      articleCount: room?.articleCount ?? topics.length,
      fetchedAt:
        room?.fetchedAt ||
        (room?.updatedAt ? new Date(room.updatedAt).toISOString() : new Date().toISOString()),
      personalized: false,
    },
    { headers: { 'Cache-Control': 'public, max-age=300' } },
  )
}
