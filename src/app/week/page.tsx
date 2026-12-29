import type { Metadata } from 'next'
import { readWeeklyData, type WeeklyData } from '@/lib/weekly-data'
import { SITE_NAME } from '@/lib/site'

export const dynamic = 'force-static'
export const revalidate = false

const SITE_URL = 'https://neutralwire.org'

export const metadata: Metadata = {
  title: `Weekly coverage reports: each 7-day snapshot — ${SITE_NAME}`,
  description:
    'One static page per ISO week. See the seven day pages, weekly story and outlet totals, the split by lean, top stories, widest-spread outlets and top compare pairs.',
  alternates: { canonical: '/week' },
  openGraph: {
    title: 'Weekly coverage reports: each 7-day snapshot',
    description:
      'Weekly snapshot counts from NeutralWire: seven day pages, weekly totals, the split by lean, top stories, outlets and compare pairs.',
    type: 'website',
    url: '/week',
    siteName: SITE_NAME,
  },
}

export function WeeksIndexView({ data }: { data: WeeklyData }) {
  const weeks = [...data.weeks].sort((a, b) => b.startDate.localeCompare(a.startDate))
  const latest = weeks[0]
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Weekly coverage reports',
    description: latest
      ? `Weekly snapshot counts from NeutralWire. Latest: ${latest.headline}.`
      : 'Weekly snapshot counts from NeutralWire.',
    url: `${SITE_URL}/week`,
    hasPart: weeks.map((week) => ({
      '@type': 'WebPage',
      name: week.headline,
      url: `${SITE_URL}/week/${week.key}`,
    })),
  }).replace(/</g, '\\u003c')

  return (
    <div
      data-weeks-index
      className="mx-auto min-h-screen max-w-4xl px-4 py-10 lg:px-6"
    >
      <a
        href="/reports"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        ← Daily coverage reports
      </a>

      <h1 className="mb-3 text-2xl font-bold tracking-tight md:text-3xl">
        Weekly coverage reports
      </h1>
      <p className="mb-4 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        One page per ISO week in the snapshot. Each page sums up the seven day
        pages for that week: stories and outlets, the share of story-lean
        mentions, the stories covered by the most outlets, the outlets with the
        widest spread and the top compare pairs. New weeks are added by the
        normal refresh. Splits add to 100 after rounding. Read{' '}
        <a href="/method" className="font-semibold underline underline-offset-2">
          How we count
        </a>
        .
      </p>
      <p className="mb-6 max-w-3xl text-xs leading-relaxed text-muted-foreground">
        These are snapshot counts, not a judgement about what is true or which
        outlet is right. Lean labels describe outlets, not single stories.
      </p>

      {weeks.length === 0 ? (
        <p className="rounded-xl border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
          No weekly reports are available yet.
        </p>
      ) : (
        <ul
          data-weeks-archive
          className="divide-y divide-border rounded-xl border border-border"
        >
          {weeks.map((week) => (
            <li key={week.key} data-week-row={week.key} className="p-4">
              <a
                href={`/week/${week.key}`}
                className="text-sm font-bold hover:underline"
              >
                Week {week.key} · {week.humanRange}
              </a>
              <p className="mt-1 text-xs text-muted-foreground">
                {week.storyCount} {week.storyCount === 1 ? 'story' : 'stories'} ·{' '}
                {week.outletCount} {week.outletCount === 1 ? 'outlet' : 'outlets'} ·{' '}
                {week.leanSplit.percents.left}% left · {week.leanSplit.percents.center}% centre ·{' '}
                {week.leanSplit.percents.right}% right
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                <a href={`/feed/week/${week.key}.xml`} className="underline">
                  /feed/week/{week.key}.xml
                </a>
              </p>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-8 flex flex-wrap gap-3 text-sm">
        <a
          href="/reports"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Daily reports
        </a>
        <a
          href="/feeds"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          All RSS feeds
        </a>
        <a
          href="/compare"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Compare outlets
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

export default function WeeksIndexPage() {
  return <WeeksIndexView data={readWeeklyData()} />
}
