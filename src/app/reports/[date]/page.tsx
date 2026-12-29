import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import {
  formatReportDateKey,
  readReportDay,
  readReportsData,
  REPORT_LEANS,
  REPORT_LEAN_LABELS,
  type ReportDay,
  type ReportLean,
} from '@/lib/reports-data'
import { SITE_NAME } from '@/lib/site'
import { splitPercentages } from '@/lib/lean-split.mjs'
import { formatIsoWeekRange, isoWeekKey } from '@/lib/reports-core.mjs'

export const dynamic = 'force-static'
export const dynamicParams = false
export const revalidate = false

const SITE_URL = 'https://neutralwire.org'

interface ReportProps {
  params: Promise<{ date: string }>
}

export function generateStaticParams() {
  return readReportsData().days.map((day) => ({ date: day.date }))
}

export function buildReportPageMetadata(day: ReportDay): {
  title: string
  description: string
  canonical: string
} {
  return {
    title: `${day.headline} — ${SITE_NAME}`,
    description: `Daily snapshot for ${day.humanDate}: ${day.storyCount} ${
      day.storyCount === 1 ? 'story' : 'stories'
    } from ${day.outletCount} ${
      day.outletCount === 1 ? 'outlet' : 'outlets'
    }. See the split by lean and the 5 stories with the widest spread across leans.`,
    canonical: `/reports/${day.date}`,
  }
}

export async function generateMetadata({ params }: ReportProps): Promise<Metadata> {
  const { date } = await params
  const day = readReportDay(date)
  if (!day) return {}
  const fields = buildReportPageMetadata(day)
  return {
    title: fields.title,
    description: fields.description,
    alternates: { canonical: fields.canonical },
    openGraph: {
      title: day.headline,
      description: fields.description,
      type: 'article',
      url: fields.canonical,
      siteName: SITE_NAME,
    },
  }
}

const LEAN_BAR_COLORS: Record<ReportLean, string> = {
  left: 'bg-blue-500',
  center: 'bg-zinc-500',
  right: 'bg-red-500',
}

function jsonLdFor(day: ReportDay): string {
  const canonical = `${SITE_URL}/reports/${day.date}`
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: day.headline,
    description: `Snapshot count of ${day.storyCount} stories from ${day.outletCount} outlets on ${day.humanDate}. Not a judgement.`,
    url: canonical,
    datePublished: day.date,
    mainEntity: {
      '@type': 'ItemList',
      name: 'Stories with the widest spread across leans',
      numberOfItems: day.topStories.length,
      itemListElement: day.topStories.map((story, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: story.title,
        url: `${SITE_URL}/story/${encodeURIComponent(story.id)}`,
      })),
    },
  }
  return JSON.stringify(ld).replace(/</g, '\\u003c')
}

export function DailyReportView({ day }: { day: ReportDay }) {
  const leanCounts = {
    left: day.storiesByLean.left || 0,
    center: day.storiesByLean.center || 0,
    right: day.storiesByLean.right || 0,
  }
  const mentionTotal = leanCounts.left + leanCounts.center + leanCounts.right
  const leanPercents = splitPercentages(leanCounts)
  const storyWord = day.storyCount === 1 ? 'story' : 'stories'
  const outletWord = day.outletCount === 1 ? 'outlet' : 'outlets'
  const previousLabel = day.previousDate ? formatReportDateKey(day.previousDate) : ''
  const nextLabel = day.nextDate ? formatReportDateKey(day.nextDate) : ''
  const weekKey = isoWeekKey(day.date)
  const weekRange = formatIsoWeekRange(weekKey)

  return (
    <div
      data-daily-report={day.date}
      className="mx-auto min-h-screen max-w-4xl px-4 py-10 lg:px-6"
    >
      <a
        href="/reports"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        ← All daily reports
      </a>

      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <time dateTime={day.date}>{day.humanDate}</time>
      </p>
      <p className="mb-3 text-xs text-muted-foreground">
        Week {weekKey} · {weekRange} ·{' '}
        <a
          href={`/week/${weekKey}`}
          data-report-week-link
          className="font-semibold underline underline-offset-2"
        >
          Step up to the week report
        </a>
      </p>
      <h1 className="mb-3 text-2xl font-bold tracking-tight md:text-3xl">
        {day.headline}
      </h1>
      <p className="mb-6 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        This daily snapshot has{' '}
        <strong className="font-semibold text-foreground" data-report-count-stories>
          {day.storyCount}
        </strong>{' '}
        {storyWord} from{' '}
        <strong className="font-semibold text-foreground" data-report-count-outlets>
          {day.outletCount}
        </strong>{' '}
        {outletWord}.
      </p>

      <section
        data-report-lean-split
        data-split-check
        data-split-total={mentionTotal}
        data-split-left-percent={leanPercents.left}
        data-split-center-percent={leanPercents.center}
        data-split-right-percent={leanPercents.right}
        aria-labelledby="report-lean-heading"
        className="rounded-2xl border border-border bg-card/40 p-5"
      >
        <h2 id="report-lean-heading" className="mb-1 text-lg font-bold">
          Split of story-lean mentions
        </h2>
        <p className="mb-2 text-xs leading-relaxed text-muted-foreground">
          Share of {mentionTotal} story-lean mentions from the day&apos;s{' '}
          {day.storyCount} {storyWord}. Each story adds one mention for each
          lean present among its outlets. Stories with no lean label are left
          out. Shares add to 100 after rounding.{' '}
          <a href="/method" className="font-semibold underline underline-offset-2">
            How we count
          </a>
          .
        </p>
        <div className="space-y-3">
          {REPORT_LEANS.map((lean) => {
            const count = leanCounts[lean]
            const percent = leanPercents[lean]
            return (
              <div
                key={lean}
                data-report-lean-row={lean}
                data-report-lean-percent={percent}
              >
                <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-semibold">{REPORT_LEAN_LABELS[lean]}</span>
                  <span>
                    <strong data-report-lean-percent-label={lean}>{percent}%</strong>{' '}
                    · <strong data-report-lean-count={lean}>{count}</strong>{' '}
                    {count === 1 ? 'mention' : 'mentions'}
                  </span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    data-report-lean-bar={lean}
                    className={`h-full rounded-full ${LEAN_BAR_COLORS[lean]}`}
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <section data-report-top-stories className="mt-8">
        <h2 className="mb-1 text-lg font-bold">
          5 stories with the widest spread across leans
        </h2>
        <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
          Spread is the highest lean count minus the lowest lean count for a
          story. Each count is the number of outlets in that lean in the story
          group.
        </p>
        {day.topStories.length === 0 ? (
          <p className="rounded-xl border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
            No stories with lean counts are in this day&apos;s snapshot.
          </p>
        ) : (
          <ol className="divide-y divide-border rounded-xl border border-border">
            {day.topStories.map((story, index) => (
              <li key={story.id} data-report-story={story.id} className="p-4">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 text-xs font-bold text-muted-foreground">
                    {index + 1}.
                  </span>
                  <div className="min-w-0">
                    <a
                      href={`/story/${encodeURIComponent(story.id)}`}
                      className="text-sm font-semibold leading-snug hover:underline"
                    >
                      {story.title}
                    </a>
                    <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      {REPORT_LEANS.map((lean) => (
                        <span key={lean} data-report-story-lean={lean}>
                          {REPORT_LEAN_LABELS[lean]}:{' '}
                          <strong className="font-semibold text-foreground">
                            {story.counts[lean] || 0}
                          </strong>
                        </span>
                      ))}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section
        data-report-method
        aria-labelledby="report-method-heading"
        className="mt-10 rounded-2xl border border-border bg-muted/20 p-5"
      >
        <h2 id="report-method-heading" className="mb-2 text-lg font-bold">
          What this shows
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          This is a snapshot count of stories dated {day.humanDate} in the
          NeutralWire dataset, not a judgement about what is true or which
          outlet is right. Lean labels describe an outlet&apos;s general
          editorial stance, not a single story.{' '}
          <a href="/method" className="font-semibold underline underline-offset-2">
            How we count
          </a>
          .
        </p>
      </section>

      <nav
        aria-label="Daily report navigation"
        className="mt-8 flex flex-wrap items-center justify-between gap-3 text-sm"
      >
        {day.previousDate ? (
          <a
            href={`/reports/${day.previousDate}`}
            data-report-prev
            className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
          >
            ← Previous day · {previousLabel}
          </a>
        ) : (
          <span />
        )}
        {day.nextDate ? (
          <a
            href={`/reports/${day.nextDate}`}
            data-report-next
            className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
          >
            Next day · {nextLabel} →
          </a>
        ) : (
          <span />
        )}
      </nav>

      <div className="mt-8 flex flex-wrap gap-3 text-sm">
        <a
          href="/reports"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          All daily reports
        </a>
        <a
          href={`/week/${weekKey}`}
          data-report-week-link-bottom
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          This week&apos;s report
        </a>
        <a
          href={`/date/${day.date}`}
          data-report-date-archive
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Stories from this day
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
      </div>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdFor(day) }}
      />
    </div>
  )
}

export default async function DailyReportPage({ params }: ReportProps) {
  const { date } = await params
  const day = readReportDay(date)
  if (!day) notFound()
  return <DailyReportView day={day} />
}
