import { AllStoriesView, buildAllStoriesMetadata } from '@/components/all-stories-view'
import { readAllStories } from '@/lib/all-stories-data'
import {
  ALL_STORIES_PER_PAGE,
  allStoriesPageCount,
} from '@/lib/all-stories'

export const dynamic = 'force-static'
export const revalidate = false

const stories = readAllStories()
const totalPages = allStoriesPageCount(stories.length)

export const metadata = buildAllStoriesMetadata(1, totalPages, stories.length)

export default function AllStoriesPage() {
  return (
    <AllStoriesView
      page={1}
      totalPages={totalPages}
      totalStories={stories.length}
      stories={stories.slice(0, ALL_STORIES_PER_PAGE)}
    />
  )
}
