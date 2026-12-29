import { readBuiltStoryPages } from './built-story-pages'
import type { AllStory } from './all-stories'

/** Newest-first list of the built story pages (same set as the sitemap). */
export function readAllStories(): AllStory[] {
  return readBuiltStoryPages().map((story) => ({
    id: story.id,
    title: story.title,
  }))
}

export function readStoryPageCount(): number {
  return readAllStories().length
}
