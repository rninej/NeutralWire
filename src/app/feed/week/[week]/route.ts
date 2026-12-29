import { readFeedCatalog, readWeekFeed } from '@/lib/feeds-data'
import { renderFeedXml } from '@/lib/feeds-core.mjs'

export const dynamic = 'force-static'
export const dynamicParams = false
export const revalidate = false

export function generateStaticParams() {
  return readFeedCatalog().weeks.map((feed) => ({ week: `${feed.key}.xml` }))
}

interface FeedRouteProps {
  params: Promise<{ week: string }>
}

export async function GET(_request: Request, { params }: FeedRouteProps) {
  const { week } = await params
  const feed = readWeekFeed(week)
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
