import { NextResponse } from 'next/server'
import { readStaticJson } from '@/lib/static-data'

export const dynamic = 'force-static'
export const revalidate = false

interface StaticRoom {
  topics?: unknown[]
}

/**
 * Static-host replacement for GET /api/v1/feed.
 *
 * GitHub Pages cannot validate API keys or read query parameters at request
 * time, so this writes a public snapshot of the top feed as a static JSON
 * file at build time. The response keeps the documented
 * { ok, topic, count, generatedAt, topics } shape.
 */
export async function GET() {
  const room = readStaticJson<StaticRoom>('news/top.json')
  const topics = Array.isArray(room?.topics) ? room!.topics.slice(0, 20) : []
  return NextResponse.json(
    {
      ok: true,
      topic: 'top',
      count: topics.length,
      generatedAt: new Date().toISOString(),
      topics,
    },
    { headers: { 'Cache-Control': 'public, max-age=300' } },
  )
}
