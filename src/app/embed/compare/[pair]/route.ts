import { readCompareData } from '@/lib/compare-data'
import {
  isValidComparePairKey,
  renderCompareEmbed,
} from '@/lib/compare-embed'

/**
 * Static embed page: /embed/compare/<outlet-a>-vs-<outlet-b>
 *
 * A raw HTML route handler (not a React page) so the embed has no root-layout
 * scripts, no header, no nav and no tracker. Every page is pre-rendered at
 * build for a pair that already has a /compare/<pair> page.
 */
export const dynamic = 'force-static'
export const dynamicParams = false
export const revalidate = false

export function generateStaticParams() {
  return readCompareData().pairs.map((pair) => ({ pair: pair.key }))
}

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ pair: string }> },
) {
  const { pair } = await ctx.params
  if (!isValidComparePairKey(pair)) {
    return new Response('Not found', { status: 404 })
  }
  const page = readCompareData().pageByKey.get(pair)
  if (!page) {
    return new Response('Not found', { status: 404 })
  }
  return new Response(renderCompareEmbed(page), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Robots-Tag': 'index, follow',
    },
  })
}
