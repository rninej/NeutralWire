import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import {
  DATE_ARCHIVE_LEAN_LABELS,
  readDateArchive,
  readDateArchiveDay,
  type DateArchiveDay,
  type DateArchiveStory,
} from '@/lib/date-archive-data'
import { readReportsData } from '@/lib/reports-data'
import { SITE_NAME } from '@/lib/site'

export const dynamic = 'force-static'
export const dynamicParams = false
export const revalidate = false

const SITE_URL = 'https://neutralwire.org'

interface DateProps {
  params: Promise<{ date: string }>
}

export function generateStaticParams() {
  return readDateArchive().days.map((day) => ({ date: day.date }))
}

export function buildDateArchivePageMetadata(day: DateArchiveDay): {
  title: string
  description: string
  canonical: string
} {
  const count = day.storyCount
  return {
    title: `Stories on ${day.humanDate} — ${SITE_NAME}`,
    description: `${count} ${count === 1 ? 'story' : 'stories'} dated ${day.humanDate}, with outlet, lean and links.`,
    canonical: `/date/${day.date}`,
  }
}

export async function generateMetadata({ params }: DateProps): Promise<Metadata> {
  const { date } = await params
  const day = readDateArchiveDay(date)
  if (!day) return {}
  const fields = buildDateArchivePageMetadata(day)
  return {
    title: fields.title,
    description: fields.description,
    alternates: {
      canonical: fields.canonical,
      types: { 'application/rss+xml': `/feed/date/${day.date}.xml` },
    },
    openGraph: {
      title: fields.title,
      description: fields.description,
      type: 'article',
      url: fields.canonical,
      siteName: SITE_NAME,
    },
  }
}

function storyOutletLinks(story: DateArchiveStory) {
  return story.outlets.map((outlet, index) => {
    const lean = outlet.rating ? DATE_ARCHIVE_LEAN_LABELS[outlet.rating] : null
    return (
      <span key={`${outlet.id || outlet.name}-${index}`}>
        {outlet.url ? (
          <a
            href={outlet.url}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-border underline-offset-2 hover:decoration-foreground"
          >
            {outlet.name}
          </a>
        ) : (
          outlet.name
        )}
        {lean ? ` (${lean})` : ''}
      </span>
    )
  })
}

export function DateArchiveDayView({
  day,
  reportDate = null,
}: {
  day: DateArchiveDay
  reportDate?: string | null
}) {
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: `Stories on ${day.humanDate}`,
    url: `${SITE_URL}/date/${day.date}`,
    datePublished: day.date,
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: day.stories.length,
      itemListElement: day.stories.map((story, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: story.title,
        url: `${SITE_URL}/story/${encodeURIComponent(story.id)}`,
      })),
    },
  }).replace(/</g, '\\u003c')

  return (
    <div
      data-date-archive-day={day.date}
      className="mx-auto min-h-screen max-w-4xl px-4 py-10 lg:px-6"
    >
      <Link
        href="/date"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        ← Stories by date
      </Link>

      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <time dateTime={day.date}>{day.date}</time>
      </p>
      <h1 className="mb-3 text-2xl font-bold tracking-tight md:text-3xl">
        Stories on {day.humanDate}
      </h1>
      <p className="mb-6 text-sm leading-relaxed text-muted-foreground">
        {day.storyCount} {day.storyCount === 1 ? 'story' : 'stories'} in the
        snapshot for this day. Newest first.
      </p>

      {day.stories.length === 0 ? (
        <p className="rounded-xl border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
          No stories are in this day&apos;s snapshot.
        </p>
      ) : (
        <ol
          data-date-story-list
          className="divide-y divide-border rounded-xl border border-border"
        >
          {day.stories.map((story) => (
            <li key={story.id} data-date-story={story.id} className="p-4">
              <Link
                href={`/story/${encodeURIComponent(story.id)}/`}
                className="text-sm font-semibold leading-snug hover:underline"
              >
                {story.title}
              </Link>
              <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {storyOutletLinks(story)}
              </p>
            </li>
          ))}
        </ol>
      )}

      <nav
        aria-label="Date archive navigation"
        className="mt-8 flex flex-wrap items-center justify-between gap-3 text-sm"
      >
        {day.previousDate ? (
          <Link
            href={`/date/${day.previousDate}`}
            rel="prev"
            data-date-prev
            className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
          >
            ← Previous day · {day.previousDate}
          </Link>
        ) : (
          <span />
        )}
        {day.nextDate ? (
          <Link
            href={`/date/${day.nextDate}`}
            rel="next"
            data-date-next
            className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
          >
            Next day · {day.nextDate} →
          </Link>
        ) : (
          <span />
        )}
      </nav>

      <div className="mt-8 flex flex-wrap gap-3 text-sm">
        <Link
          href="/date"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          All dates
        </Link>
        {reportDate ? (
          <Link
            href={`/reports/${reportDate}`}
            className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
          >
            Daily report for this day
          </Link>
        ) : null}
        <Link
          href="/"
          className="rounded-md bg-primary px-3 py-2 font-semibold text-primary-foreground hover:opacity-90"
        >
          Open today&apos;s stories
        </Link>
      </div>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd }}
      />
    </div>
  )
}

export default async function DateArchiveDayPage({ params }: DateProps) {
  const { date } = await params
  const day = readDateArchiveDay(date)
  if (!day) notFound()
  const reportDate = readReportsData().days.some((row) => row.date === day.date)
    ? day.date
    : null
  return <DateArchiveDayView day={day} reportDate={reportDate} />
}
