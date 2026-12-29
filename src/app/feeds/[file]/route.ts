import { readFeedCatalog } from '@/lib/feeds-data'
import { renderOpml } from '@/lib/feeds-core.mjs'

export const dynamic = 'force-static'
export const dynamicParams = false
export const revalidate = false

export function generateStaticParams() {
  return [{ file: 'neutralwire.opml' }]
}

interface OpmlRouteProps {
  params: Promise<{ file: string }>
}

export async function GET(_request: Request, { params }: OpmlRouteProps) {
  const { file } = await params
  if (file !== 'neutralwire.opml') {
    return new Response('Not found', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  }
  return new Response(renderOpml(readFeedCatalog()), {
    headers: {
      'Content-Type': 'text/x-opml; charset=utf-8',
      'Content-Disposition': 'attachment; filename="neutralwire.opml"',
      'Cache-Control': 'public, max-age=3600',
    },
  })
}
