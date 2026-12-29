import { readStaticJson } from './static-data'
import { readBuiltStoryPages } from './built-story-pages'
import type { OpenDataSource } from './open-data-schema'
import { buildTopStories, type TopStory } from './top-stories'

/** Top built stories with outlet splits, used by the home page and search JSON. */
export function readTopStories(limit?: number): TopStory[] {
  const openData = readStaticJson<OpenDataSource>('open-data.json')
  const stories = Array.isArray(openData?.stories) ? openData.stories : []
  return buildTopStories(readBuiltStoryPages(), stories, limit)
}
