import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { SITE_NAME } from '@/lib/site'
import {
  allStoriesHref,
  type AllStory,
} from '@/lib/all-stories'

export function buildAllStoriesMetadata(
  page: number,
  totalPages: number,
  totalStories: number,
): Metadata {
  const pageLabel = page > 1 ? ` — page ${page}` : ''
  const title = `All stories${pageLabel} — ${SITE_NAME}`
  const description =
    page > 1
      ? `Page ${page} of ${totalPages} of all ${totalStories} NeutralWire story pages. Each link opens the left, centre and right coverage of one story.`
      : `Browse all ${totalStories} NeutralWire story pages, newest first. Each link opens the left, centre and right coverage of one story.`
  return {
    title,
    description,
    alternates: { canonical: allStoriesHref(page) },
    openGraph: {
      title: `All stories${pageLabel} — NeutralWire`,
      description,
      type: 'article',
      url: allStoriesHref(page),
      siteName: SITE_NAME,
    },
  }
}

function pageNumbers(totalPages: number): number[] {
  return Array.from({ length: Math.max(1, totalPages) }, (_, index) => index + 1)
}

export function AllStoriesView({
  page,
  totalPages,
  totalStories,
  stories,
}: {
  page: number
  totalPages: number
  totalStories: number
  stories: readonly AllStory[]
}) {
  const pages = pageNumbers(totalPages)
  const linkClass =
    'rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted'

  return (
    <div
      data-all-stories
      data-all-stories-page={page}
      className="mx-auto min-h-screen max-w-3xl px-4 py-10 lg:px-6"
    >
      <Link
        href="/"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to the stories
      </Link>

      <h1 className="mb-3 text-2xl font-bold tracking-tight">
        All stories
      </h1>
      <p className="mb-6 text-sm leading-relaxed text-muted-foreground">
        All {totalStories} story pages in the current snapshot, newest first.
        Page {page} of {totalPages}. Each story has its own page with left,
        centre and right coverage.
      </p>

      {stories.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No story pages are in this snapshot.
        </p>
      ) : (
        <ol
          data-all-stories-list
          className="divide-y divide-border rounded-xl border border-border"
        >
          {stories.map((story) => (
            <li key={story.id} className="px-4 py-2 text-sm">
              <Link
                href={`/story/${encodeURIComponent(story.id)}`}
                className="font-medium leading-snug hover:underline"
              >
                {story.title}
              </Link>
            </li>
          ))}
        </ol>
      )}

      <nav
        aria-label="All stories pages"
        className="mt-6 flex flex-wrap items-center gap-2 text-xs"
      >
        {page > 1 ? (
          <Link
            href={allStoriesHref(page - 1)}
            rel="prev"
            className={linkClass}
          >
            Previous
          </Link>
        ) : null}
        {pages.map((n) =>
          n === page ? (
            <span
              key={n}
              aria-current="page"
              className="rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground"
            >
              {n}
            </span>
          ) : (
            <Link key={n} href={allStoriesHref(n)} className={linkClass}>
              {n}
            </Link>
          ),
        )}
        {page < totalPages ? (
          <Link
            href={allStoriesHref(page + 1)}
            rel="next"
            className={linkClass}
          >
            Next
          </Link>
        ) : null}
      </nav>
    </div>
  )
}
