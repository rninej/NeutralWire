import type { Metadata } from 'next'
import Link from 'next/link'
import { readDateArchive, type DateArchiveData } from '@/lib/date-archive-data'
import { SITE_NAME } from '@/lib/site'

export const dynamic = 'force-static'
export const revalidate = false

const SITE_URL = 'https://neutralwire.org'

export const metadata: Metadata = {
  title: `Stories by date — ${SITE_NAME}`,
  description:
    'Browse every NeutralWire story by the day it was last updated. Each day lists its stories with outlets, leans and links.',
  alternates: { canonical: '/date' },
  openGraph: {
    title: 'Stories by date — NeutralWire',
    description:
      'Browse every NeutralWire story by the day it was last updated, with outlets, leans and links.',
    type: 'website',
    url: '/date',
    siteName: SITE_NAME,
  },
}

export function DateArchiveIndexView({ data }: { data: DateArchiveData }) {
  const days = [...data.days].sort((a, b) => b.date.localeCompare(a.date))
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Stories by date',
    description: 'Every NeutralWire story grouped by date.',
    url: `${SITE_URL}/date`,
    hasPart: days.map((day) => ({
      '@type': 'CollectionPage',
      name: `${day.humanDate}: ${day.storyCount} ${day.storyCount === 1 ? 'story' : 'stories'}`,
      url: `${SITE_URL}/date/${day.date}`,
    })),
  }).replace(/</g, '\\u003c')

  return (
    <div
      data-date-archive
      className="mx-auto min-h-screen max-w-4xl px-4 py-10 lg:px-6"
    >
      <Link
        href="/reports"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        ← Daily coverage reports
      </Link>

      <h1 className="mb-3 text-2xl font-bold tracking-tight md:text-3xl">
        Stories by date
      </h1>
      <p className="mb-6 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        Every story in the snapshot, grouped by the UTC date it was last
        updated. Days are newest first. Each day lists its stories with outlet,
        lean and link.
      </p>

      {days.length === 0 ? (
        <p className="rounded-xl border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
          No dated stories are in this snapshot.
        </p>
      ) : (
        <ul
          data-date-archive-list
          className="divide-y divide-border rounded-xl border border-border"
        >
          {days.map((day) => (
            <li key={day.date} data-date-row={day.date} className="p-4">
              <Link
                href={`/date/${day.date}`}
                className="text-sm font-bold hover:underline"
              >
                {day.humanDate}
              </Link>
              <p className="mt-1 text-xs text-muted-foreground">
                <time dateTime={day.date}>{day.date}</time> ·{' '}
                {day.storyCount} {day.storyCount === 1 ? 'story' : 'stories'}
              </p>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-8 flex flex-wrap gap-3 text-sm">
        <Link
          href="/reports"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Daily coverage reports
        </Link>
        <Link
          href="/all-stories"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          All stories
        </Link>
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

export default function DateArchiveIndexPage() {
  return <DateArchiveIndexView data={readDateArchive()} />
}
