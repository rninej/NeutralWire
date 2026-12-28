import { readStaticManifest, readStaticStory } from '@/lib/static-data'
import { dedupeTopic } from '@/lib/topic-dedupe'
import {
  isValidStoryId,
  renderStoryEmbed,
  selectEmbedStoryIds,
} from '@/lib/embed'

/**
 * Static embed page: /embed/story/<id>
 *
 * A raw HTML route handler (not a React page) so the embed has no root-layout
 * scripts, no header, no nav and no tracker. Every page is pre-rendered at
 * build from the same public/data story snapshots as /story/<id>.
 */
export const dynamic = 'force-static'
export const dynamicParams = false
export const revalidate = false

export function generateStaticParams() {
  const ids = selectEmbedStoryIds(readStaticManifest().storyIds || [])
  return ids.map((id) => ({ id }))
}

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params
  if (!isValidStoryId(id)) {
    return new Response('Not found', { status: 404 })
  }
  const data = readStaticStory(id)
  if (!data?.topic?.title) {
    return new Response('Not found', { status: 404 })
  }
  const topic = dedupeTopic(data.topic)
  const html = renderStoryEmbed(id, topic)
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  })
}
