import { readFeedCatalog, readPairFeed } from '@/lib/feeds-data'
import { renderFeedXml } from '@/lib/feeds-core.mjs'

export const dynamic = 'force-static'
export const dynamicParams = false
export const revalidate = false

export function generateStaticParams() {
  return readFeedCatalog().pairs.map((feed) => ({ pair: `${feed.key}.xml` }))
}

interface FeedRouteProps {
  params: Promise<{ pair: string }>
}

export async function GET(_request: Request, { params }: FeedRouteProps) {
  const { pair } = await params
  const feed = readPairFeed(pair)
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
