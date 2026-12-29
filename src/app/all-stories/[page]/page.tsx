import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { AllStoriesView, buildAllStoriesMetadata } from '@/components/all-stories-view'
import { readAllStories } from '@/lib/all-stories-data'
import {
  ALL_STORIES_PER_PAGE,
  allStoriesPageCount,
  buildAllStoryPages,
} from '@/lib/all-stories'

export const dynamic = 'force-static'
export const dynamicParams = false
export const revalidate = false

export function generateStaticParams() {
  const pages = allStoriesPageCount(readAllStories().length)
  return Array.from({ length: Math.max(0, pages - 1) }, (_, index) => ({
    page: String(index + 2),
  }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ page: string }>
}): Promise<Metadata> {
  const { page } = await params
  const stories = readAllStories()
  return buildAllStoriesMetadata(
    Number(page),
    allStoriesPageCount(stories.length),
    stories.length,
  )
}

export default async function AllStoriesNumberedPage({
  params,
}: {
  params: Promise<{ page: string }>
}) {
  const { page } = await params
  const pageNumber = Number(page)
  const allStories = readAllStories()
  const pages = buildAllStoryPages(allStories, ALL_STORIES_PER_PAGE)
  const current = pages.find((item) => item.page === pageNumber)
  if (!current) notFound()

  return (
    <AllStoriesView
      page={current.page}
      totalPages={pages.length}
      totalStories={allStories.length}
      stories={current.stories}
    />
  )
}
