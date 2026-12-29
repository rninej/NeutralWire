import { NextResponse } from 'next/server'
import { readStoryIndex } from '@/lib/static-data'
import { SITE_URL } from '@/lib/site'
import { buildNewsSitemapXml } from '@/lib/news-sitemap'

/**
 * Google News sitemap — built once at build time from the static story index.
 *
 * Lists only stories whose latestSeen (latest_seen_utc) is within the last
 * 48 hours, newest first, capped at 1,000 URLs. If fewer than 5 stories are
 * fresh, the newest 20 stories are used instead so the file stays useful.
 * Each URL carries the required news:news fields plus news:keywords with the
 * outlet names covering that story.
 *
 * URL: https://neutralwire.org/news-sitemap.xml
 */

export const runtime = 'nodejs'
export const dynamic = 'force-static'
export const revalidate = false

const CDN_CACHE = 'public, s-maxage=3600, stale-while-revalidate=86400'

export async function GET() {
  const built = buildNewsSitemapXml(readStoryIndex(), Date.now(), SITE_URL)
  const etag = `"nw-news-${built.newest ?? 0}-${built.urlCount}"`

  return new NextResponse(built.xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': CDN_CACHE,
      ETag: etag,
    },
  })
}
