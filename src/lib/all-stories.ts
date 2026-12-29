/**
 * all-stories.ts — pure pagination helpers for /all-stories.
 * The home page keeps the top stories only; the full built story list lives
 * on these paginated pages.
 */

export const ALL_STORIES_PER_PAGE = 200

export interface AllStory {
  id: string
  title: string
}

export interface AllStoriesPage {
  page: number
  stories: AllStory[]
}

export function allStoriesPageCount(
  totalStories: number,
  perPage = ALL_STORIES_PER_PAGE,
): number {
  const total = Number.isFinite(totalStories) ? Math.max(0, Math.floor(totalStories)) : 0
  const size = Number.isFinite(perPage) ? Math.max(1, Math.floor(perPage)) : ALL_STORIES_PER_PAGE
  return Math.max(1, Math.ceil(total / size))
}

export function allStoriesHref(page: number): string {
  const n = Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1
  return n <= 1 ? '/all-stories' : `/all-stories/${n}`
}

export function buildAllStoryPages(
  stories: readonly AllStory[] | null | undefined,
  perPage = ALL_STORIES_PER_PAGE,
): AllStoriesPage[] {
  const list = Array.isArray(stories) ? stories : []
  const size = Number.isFinite(perPage) ? Math.max(1, Math.floor(perPage)) : ALL_STORIES_PER_PAGE
  const totalPages = allStoriesPageCount(list.length, size)
  return Array.from({ length: totalPages }, (_, index) => ({
    page: index + 1,
    stories: list.slice(index * size, (index + 1) * size),
  }))
}
