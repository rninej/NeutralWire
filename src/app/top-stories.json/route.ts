import {
  buildTopStoriesSearchIndex,
  HOME_TOP_STORIES,
} from '@/lib/top-stories'
import { readTopStories } from '@/lib/top-stories-data'

export const dynamic = 'force-static'
export const revalidate = false

/**
 * Small search index for the home top-stories box. The home page loads this
 * file only after the visitor types. Static export writes top-stories.json.
 */
export async function GET() {
  const payload = buildTopStoriesSearchIndex(
    readTopStories(HOME_TOP_STORIES),
  )
  return new Response(JSON.stringify(payload), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  })
}
