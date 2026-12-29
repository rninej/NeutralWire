import { readCountryFeed, readFeedCatalog } from '@/lib/feeds-data'
import { renderFeedXml } from '@/lib/feeds-core.mjs'

export const dynamic = 'force-static'
export const dynamicParams = false
export const revalidate = false

export function generateStaticParams() {
  return readFeedCatalog().countries.map((feed) => ({ slug: `${feed.slug}.xml` }))
}

interface FeedRouteProps {
  params: Promise<{ slug: string }>
}

export async function GET(_request: Request, { params }: FeedRouteProps) {
  const { slug } = await params
  const feed = readCountryFeed(slug)
  if (!feed) {
    return new Response('Not found', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  }
  return new Response(renderFeedXml(feed), {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  })
}
