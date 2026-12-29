import type { Metadata } from 'next'
import { readReportsData, type ReportsData } from '@/lib/reports-data'
import { SITE_NAME } from '@/lib/site'

export const dynamic = 'force-static'
export const revalidate = false

const SITE_URL = 'https://neutralwire.org'

export const metadata: Metadata = {
  title: `Daily coverage reports: how outlets split the news — ${SITE_NAME}`,
  description:
    'One static page per day. See how many stories and outlets were in the NeutralWire snapshot, how stories split by outlet lean, and the stories with the widest spread across leans.',
  alternates: { canonical: '/reports' },
  openGraph: {
    title: 'Daily coverage reports: how outlets split the news',
    description:
      'Daily snapshot counts from NeutralWire: stories and outlets per day, the split by lean, and the stories with the widest spread.',
    type: 'website',
    url: '/reports',
    siteName: SITE_NAME,
  },
}

export function ReportsIndexView({ data }: { data: ReportsData }) {
  const days = [...data.days].sort((a, b) => b.date.localeCompare(a.date))
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Daily coverage reports',
    description:
      'Daily snapshot counts of how news outlets covered the day’s stories on NeutralWire.',
    url: `${SITE_URL}/reports`,
    hasPart: days.map((day) => ({
      '@type': 'WebPage',
      name: day.headline,
      url: `${SITE_URL}/reports/${day.date}`,
    })),
  }).replace(/</g, '\\u003c')

  return (
    <div
      data-reports-index
      className="mx-auto min-h-screen max-w-4xl px-4 py-10 lg:px-6"
    >
      <a
        href="/media-bias-chart"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        ← Media bias chart
      </a>

      <h1 className="mb-3 text-2xl font-bold tracking-tight md:text-3xl">
        Daily coverage reports
      </h1>
      <p className="mb-4 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        One page per day that has stories in the snapshot. Each page sums up how
        outlets covered that day&apos;s stories: the number of stories and
        outlets, the share of story-lean mentions, and the 5 stories with the
        widest spread across leans. New days are added by the normal refresh.
        See the <a href="/week" className="font-semibold underline underline-offset-2">weekly reports</a> for seven-day totals. Splits add to 100 after rounding. Read{' '}
        <a href="/method" className="font-semibold underline underline-offset-2">
          How we count
        </a>
        .
      </p>
      <p className="mb-6 max-w-3xl text-xs leading-relaxed text-muted-foreground">
        These are snapshot counts, not a judgement about what is true or which
        outlet is right. Lean labels describe outlets, not single stories.
      </p>

      {days.length === 0 ? (
        <p className="rounded-xl border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
          No daily reports are available yet.
        </p>
      ) : (
        <ul
          data-reports-archive
          className="divide-y divide-border rounded-xl border border-border"
        >
          {days.map((day) => (
            <li key={day.date} data-report-row={day.date} className="p-4">
              <a
                href={`/reports/${day.date}`}
                className="text-sm font-bold hover:underline"
              >
                {day.headline}
              </a>
              <p className="mt-1 text-xs text-muted-foreground">
                <time dateTime={day.date}>{day.humanDate}</time> ·{' '}
                {day.storyCount} {day.storyCount === 1 ? 'story' : 'stories'} ·{' '}
                {day.outletCount} {day.outletCount === 1 ? 'outlet' : 'outlets'}
              </p>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-8 flex flex-wrap gap-3 text-sm">
        <a
          href="/week"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Weekly reports
        </a>
        <a
          href="/date"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Stories by date
        </a>
        <a
          href="/compare"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Compare outlets
        </a>
        <a
          href="/media-bias-chart"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Media bias chart
        </a>
        <a
          href="/"
          className="rounded-md bg-primary px-3 py-2 font-semibold text-primary-foreground hover:opacity-90"
        >
          Open today&apos;s stories
        </a>
      </div>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd }}
      />
    </div>
  )
}

export default function ReportsIndexPage() {
  return <ReportsIndexView data={readReportsData()} />
}
