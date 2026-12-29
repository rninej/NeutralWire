import { NextResponse } from 'next/server'
import { SITE_URL } from '@/lib/site'
import { buildSitemapIndexXml } from '@/lib/news-sitemap'

/**
 * Sitemap index — lists both site sitemaps with their build-time lastmod.
 *
 * URL: https://neutralwire.org/sitemap-index.xml
 */

export const runtime = 'nodejs'
export const dynamic = 'force-static'
export const revalidate = false

const CDN_CACHE = 'public, s-maxage=21600, stale-while-revalidate=86400'

export async function GET() {
  const now = Date.now()
  const xml = buildSitemapIndexXml(
    [
      { loc: `${SITE_URL}/sitemap.xml`, lastmod: now },
      { loc: `${SITE_URL}/news-sitemap.xml`, lastmod: now },
    ],
    SITE_URL,
  )

  return new NextResponse(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': CDN_CACHE,
      ETag: `"nw-sitemap-index-${now}"`,
    },
  })
}
