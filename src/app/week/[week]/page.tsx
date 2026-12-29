import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import {
  readWeeklyData,
  readWeeklyReport,
  WEEK_LEANS,
  WEEK_LEAN_LABELS,
  type WeekReport,
  type WeekLean,
} from '@/lib/weekly-data'
import { readCompareData } from '@/lib/compare-data'
import { outletSlugForSource } from '@/lib/outlet-slugs'
import { builtOutletSlugForSource } from '@/lib/story-page-data'
import { SITE_NAME } from '@/lib/site'

export const dynamic = 'force-static'
export const dynamicParams = false
export const revalidate = false

const SITE_URL = 'https://neutralwire.org'

interface WeekProps {
  params: Promise<{ week: string }>
}

export function generateStaticParams() {
  return readWeeklyData().weeks.map((week) => ({ week: week.key }))
}

export function buildWeekPageMetadata(week: WeekReport): {
  title: string
  description: string
  canonical: string
} {
  return {
    title: `${week.headline} — ${SITE_NAME}`,
    description: `${week.headline}. See the seven day pages, the stories covered by the most outlets, the outlets with the widest spread and the top compare pairs for this week.`,
    canonical: `/week/${week.key}`,
  }
}

export async function generateMetadata({ params }: WeekProps): Promise<Metadata> {
  const { week: key } = await params
  const week = readWeeklyReport(key)
  if (!week) return {}
  const fields = buildWeekPageMetadata(week)
  return {
    title: fields.title,
    description: fields.description,
    alternates: {
      canonical: fields.canonical,
      types: { 'application/rss+xml': week.feedPath },
    },
    openGraph: {
      title: week.headline,
      description: fields.description,
      type: 'article',
      url: fields.canonical,
      siteName: SITE_NAME,
    },
  }
}

const LEAN_BAR_COLORS: Record<WeekLean, string> = {
  left: 'bg-blue-500',
  center: 'bg-zinc-500',
  right: 'bg-red-500',
}

function weekdayLabel(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return dateKey
  return date.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })
}

function pairKeyFor(a: { id: string; name: string }, b: { id: string; name: string }): string {
  const aSlug = outletSlugForSource(a.id, a.name) || 'outlet'
  const bSlug = outletSlugForSource(b.id, b.name) || 'outlet'
  return aSlug <= bSlug ? `${aSlug}-vs-${bSlug}` : `${bSlug}-vs-${aSlug}`
}

function jsonLdFor(week: WeekReport): string {
  const canonical = `${SITE_URL}/week/${week.key}`
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: week.headline,
    description: week.headline,
    url: canonical,
    datePublished: week.startDate,
    mainEntity: {
      '@type': 'ItemList',
      name: 'Stories covered by the most outlets this week',
      numberOfItems: week.topStories.length,
      itemListElement: week.topStories.map((story, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: story.title,
        url: `${SITE_URL}/story/${encodeURIComponent(story.id)}`,
      })),
    },
  }
  return JSON.stringify(ld).replace(/</g, '\\u003c')
}

export function WeeklyReportView({
  week,
  knownPairKeys = new Set<string>(),
  outletSlugFor = outletSlugForSource,
}: {
  week: WeekReport
  knownPairKeys?: ReadonlySet<string>
  outletSlugFor?: (id?: string, name?: string) => string | null
}) {
  const outletSlug = (id?: string, name?: string): string | null => outletSlugFor(id, name)
  const leanCounts = week.storiesByLean
  const leanPercents = week.leanSplit.percents
  const mentionTotal = week.leanSplit.total
  const storyWord = week.storyCount === 1 ? 'story' : 'stories'
  const outletWord = week.outletCount === 1 ? 'outlet' : 'outlets'

  return (
    <main
      id="main-content"
      tabIndex={-1}
      data-week-page={week.key}
      className="mx-auto min-h-screen max-w-4xl px-4 py-10 outline-none lg:px-6"
    >
      <div className="mb-8 flex flex-wrap items-center gap-3 text-sm">
        <a href="/week" className="inline-flex items-center gap-2 text-muted-foreground hover:underline">
          ← All weekly reports
        </a>
        <a
          href={`/feed/week/${week.key}.xml`}
          data-week-feed-link
          className="text-muted-foreground hover:underline"
        >
          Weekly RSS feed
        </a>
      </div>

      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        ISO week {week.key} · <time dateTime={week.startDate}>{week.startDate}</time> to{' '}
        <time dateTime={week.endDate}>{week.endDate}</time>
      </p>
      <h1 className="mb-3 text-2xl font-bold tracking-tight md:text-3xl">
        Weekly coverage report: {week.humanRange}
      </h1>
      <p className="mb-6 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        This weekly snapshot has{' '}
        <strong className="font-semibold text-foreground" data-week-count-stories>
          {week.storyCount}
        </strong>{' '}
        {storyWord} from{' '}
        <strong className="font-semibold text-foreground" data-week-count-outlets>
          {week.outletCount}
        </strong>{' '}
        {outletWord} across seven UTC days. {week.headline}.
      </p>

      <section
        data-week-lean-split
        data-split-check
        data-split-total={mentionTotal}
        data-split-left-percent={leanPercents.left}
        data-split-center-percent={leanPercents.center}
        data-split-right-percent={leanPercents.right}
        aria-labelledby="week-lean-heading"
        className="rounded-2xl border border-border bg-card/40 p-5"
      >
        <h2 id="week-lean-heading" className="mb-1 text-lg font-bold">
          Split of story-lean mentions
        </h2>
        <p className="mb-2 text-xs leading-relaxed text-muted-foreground">
          Share of {mentionTotal} story-lean mentions from the week&apos;s{' '}
          {week.storyCount} {storyWord}. Each story adds one mention for each
          lean present among its outlets. Stories with no lean label are left
          out. Shares add to 100 after rounding.{' '}
          <a href="/method" className="font-semibold underline underline-offset-2">
            How we count
          </a>
          .
        </p>
        <div className="space-y-3">
          {WEEK_LEANS.map((lean) => {
            const count = leanCounts[lean]
            const percent = leanPercents[lean]
            return (
              <div
                key={lean}
                data-week-lean-row={lean}
                data-week-lean-percent={percent}
              >
                <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-semibold">{WEEK_LEAN_LABELS[lean]}</span>
                  <span>
                    <strong data-week-lean-percent-label={lean}>{percent}%</strong>{' '}
                    · <strong data-week-lean-count={lean}>{count}</strong>{' '}
                    {count === 1 ? 'mention' : 'mentions'}
                  </span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    data-week-lean-bar={lean}
                    className={`h-full ${LEAN_BAR_COLORS[lean]}`}
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <section aria-labelledby="week-days-heading" className="mt-8">
        <h2 id="week-days-heading" className="mb-2 text-lg font-bold">
          The seven days
        </h2>
        <ol
          data-week-days
          className="divide-y divide-border rounded-xl border border-border"
        >
          {week.days.map((day) => (
            <li
              key={day.date}
              data-week-day={day.date}
              data-week-day-stories={day.storyCount}
              className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm"
            >
              <div>
                <span className="font-semibold">{weekdayLabel(day.date)}</span>{' '}
                <span className="text-muted-foreground">· {day.humanDate}</span>
                <p className="mt-1 text-xs text-muted-foreground">
                  {day.storyCount} {day.storyCount === 1 ? 'story' : 'stories'} ·{' '}
                  {day.outletCount} {day.outletCount === 1 ? 'outlet' : 'outlets'}
                </p>
              </div>
              {day.hasPage ? (
                <a
                  href={`/reports/${day.date}`}
                  data-week-day-link={day.date}
                  className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
                >
                  Daily report · {day.date}
                </a>
              ) : (
                <span className="text-xs text-muted-foreground">
                  No daily report for this day
                </span>
              )}
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="week-stories-heading" className="mt-8">
        <h2 id="week-stories-heading" className="mb-2 text-lg font-bold">
          Stories covered by the most outlets
        </h2>
        {week.topStories.length === 0 ? (
          <p className="rounded-xl border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
            No stories are in this week&apos;s snapshot.
          </p>
        ) : (
          <ol
            data-week-top-stories
            className="divide-y divide-border rounded-xl border border-border"
          >
            {week.topStories.map((story, index) => (
              <li key={story.id} data-week-story={story.id} className="p-4">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 text-xs font-bold text-muted-foreground">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <a
                      href={`/story/${encodeURIComponent(story.id)}`}
                      className="text-sm font-semibold leading-snug hover:underline"
                    >
                      {story.title}
                    </a>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {story.outletCount} {story.outletCount === 1 ? 'outlet' : 'outlets'} ·
                      spread {story.spread} ·{' '}
                      {WEEK_LEANS.map((lean) => (
                        <span key={lean}>
                          {WEEK_LEAN_LABELS[lean]}:{' '}
                          <strong className="font-semibold text-foreground">
                            {story.counts[lean] || 0}
                          </strong>
                          {lean === 'right' ? '' : ' · '}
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

      <section aria-labelledby="week-outlets-heading" className="mt-8">
        <h2 id="week-outlets-heading" className="mb-2 text-lg font-bold">
          Outlets with the widest spread
        </h2>
        <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
          Outlets that covered stories with the widest range of outlet leans
          that week.
        </p>
        {week.topOutlets.length === 0 ? (
          <p className="rounded-xl border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
            No outlet spread data is available for this week.
          </p>
        ) : (
          <ol
            data-week-top-outlets
            className="divide-y divide-border rounded-xl border border-border"
          >
            {week.topOutlets.map((outlet, index) => {
              const slug = outletSlug(outlet.id, outlet.name)
              return (
                <li
                  key={`${outlet.id}-${outlet.name}`}
                  data-week-outlet={outlet.id}
                  className="p-4 text-sm"
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 text-xs font-bold text-muted-foreground">
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      {slug ? (
                        <a href={`/outlet/${encodeURIComponent(slug)}`} className="font-semibold hover:underline">
                          {outlet.name}
                        </a>
                      ) : (
                        <span className="font-semibold">{outlet.name}</span>
                      )}
                      <p className="mt-1 text-xs text-muted-foreground">
                        {outlet.storyCount} {outlet.storyCount === 1 ? 'story' : 'stories'} ·
                        widest spread {outlet.widestSpread} of outlet leans
                        {outlet.widestStoryId ? (
                          <>
                            {' '}·{' '}
                            <a
                              href={`/story/${encodeURIComponent(outlet.widestStoryId)}`}
                              className="underline"
                            >
                              {outlet.widestStoryTitle || outlet.widestStoryId}
                            </a>
                          </>
                        ) : null}
                      </p>
                    </div>
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </section>

      <section aria-labelledby="week-pairs-heading" className="mt-8">
        <h2 id="week-pairs-heading" className="mb-2 text-lg font-bold">
          Top compare pairs
        </h2>
        <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
          Outlet pairs that both covered the most stories this week.
        </p>
        {week.topPairs.length === 0 ? (
          <p className="rounded-xl border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
            No outlet pair shared two or more stories this week.
          </p>
        ) : (
          <ol
            data-week-top-pairs
            className="divide-y divide-border rounded-xl border border-border"
          >
            {week.topPairs.map((pair) => {
              const key = pairKeyFor(pair.a, pair.b)
              const aSlug = outletSlug(pair.a.id, pair.a.name)
              const bSlug = outletSlug(pair.b.id, pair.b.name)
              return (
                <li key={key} data-week-pair={key} className="p-4 text-sm">
                  {knownPairKeys.has(key) ? (
                    <a href={`/compare/${encodeURIComponent(key)}`} className="font-semibold hover:underline">
                      {pair.a.name} vs {pair.b.name}
                    </a>
                  ) : (
                    <span className="font-semibold">
                      {aSlug ? (
                        <a href={`/outlet/${encodeURIComponent(aSlug)}`} className="hover:underline">
                          {pair.a.name}
                        </a>
                      ) : (
                        pair.a.name
                      )}{' '}
                      vs{' '}
                      {bSlug ? (
                        <a href={`/outlet/${encodeURIComponent(bSlug)}`} className="hover:underline">
                          {pair.b.name}
                        </a>
                      ) : (
                        pair.b.name
                      )}
                    </span>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {pair.sharedCount} shared {pair.sharedCount === 1 ? 'story' : 'stories'}
                  </p>
                </li>
              )
            })}
          </ol>
        )}
      </section>

      <section
        data-week-method
        aria-labelledby="week-method-heading"
        className="mt-10 rounded-2xl border border-border bg-muted/20 p-5"
      >
        <h2 id="week-method-heading" className="mb-2 text-lg font-bold">
          What this shows
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          This is a snapshot count of stories dated {week.humanRange} in the
          NeutralWire dataset, not a judgement about what is true or which
          outlet is right. Lean labels describe an outlet&apos;s general
          editorial stance, not a single story.{' '}
          <a href="/method" className="font-semibold underline underline-offset-2">
            How we count
          </a>
          .
        </p>
      </section>

      <nav aria-label="Weekly report links" className="mt-8 flex flex-wrap gap-3 text-sm">
        <a
          href="/week"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          All weekly reports
        </a>
        <a
          href="/reports"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Daily reports
        </a>
        <a
          href={`/feed/week/${week.key}.xml`}
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Weekly RSS feed
        </a>
        <a
          href="/compare"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Compare outlets
        </a>
      </nav>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdFor(week) }}
      />
    </main>
  )
}

export default async function WeeklyReportPage({ params }: WeekProps) {
  const { week: key } = await params
  const week = readWeeklyReport(key)
  if (!week) notFound()
  const knownPairKeys = new Set(readCompareData().pairs.map((pair) => pair.key))
  return (
    <WeeklyReportView
      week={week}
      knownPairKeys={knownPairKeys}
      outletSlugFor={builtOutletSlugForSource}
    />
  )
}
