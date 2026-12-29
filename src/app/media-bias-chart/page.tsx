import type { Metadata } from 'next'
import Link from '@/components/no-prefetch-link'
import { ArrowLeft, ArrowLeftRight, ExternalLink, Scale, Users } from 'lucide-react'
import { NEWS_SOURCES } from '@/lib/news-sources'
import {
  readStaticJson,
  readStaticManifest,
  readStoryIndex,
} from '@/lib/static-data'
import { selectNewestStoryPages, STORY_PAGE_LIMIT } from '@/lib/story-pages'
import { SITE_NAME } from '@/lib/site'
import {
  buildMediaBiasChart,
  filterStoriesToIds,
  type MediaBiasChart,
} from '@/lib/media-bias-chart'
import type { OpenDataSource } from '@/lib/open-data-schema'

export const dynamic = 'force-static'
export const revalidate = false

export const metadata: Metadata = {
  title: `Media bias chart: 96 news outlets, left, centre and right — ${SITE_NAME}`,
  description:
    'See all 96 news outlets NeutralWire tracks on a plain HTML media bias chart. Outlets are grouped left, centre and right, with story counts and links to each outlet page.',
  alternates: { canonical: '/media-bias-chart' },
  openGraph: {
    title: 'Media bias chart: 96 news outlets, left, centre and right',
    description:
      'A plain HTML chart of the 96 news outlets NeutralWire tracks, grouped left, centre and right, with story counts and links to each outlet page.',
    type: 'article',
    url: '/media-bias-chart',
    siteName: SITE_NAME,
  },
}

const SECTION_STYLE = {
  left: {
    dot: 'bg-blue-500',
    text: 'text-blue-600 dark:text-blue-400',
    bar: 'bg-blue-500',
    border: 'border-t-blue-500',
  },
  center: {
    dot: 'bg-zinc-400',
    text: 'text-zinc-600 dark:text-zinc-400',
    bar: 'bg-zinc-500',
    border: 'border-t-zinc-400',
  },
  right: {
    dot: 'bg-red-500',
    text: 'text-red-600 dark:text-red-400',
    bar: 'bg-red-500',
    border: 'border-t-red-500',
  },
} as const

function readChart(): MediaBiasChart {
  const openData = readStaticJson<
    OpenDataSource & { snapshotUpdatedAt?: unknown }
  >('open-data.json')
  const openOutlets = Array.isArray(openData?.outlets) ? openData.outlets : []
  const outlets =
    openOutlets.length > 0
      ? openOutlets
      : NEWS_SOURCES.map((source) => ({
          id: source.id,
          name: source.name,
          homepage: source.homepage,
          rating: source.leaning,
          country: source.country,
        }))
  const allStories = Array.isArray(openData?.stories)
    ? openData.stories
    : undefined
  const builtIds = new Set(
    selectNewestStoryPages(readStoryIndex(), STORY_PAGE_LIMIT).map(
      (story) => story.id,
    ),
  )
  const stories =
    allStories && builtIds.size > 0
      ? filterStoriesToIds(allStories, builtIds)
      : allStories
  const manifest = readStaticManifest()
  return buildMediaBiasChart({
    outlets,
    stories,
    snapshotUpdatedAt: openData?.snapshotUpdatedAt || manifest.updatedAt,
  })
}

function storyCountLabel(count: number | null): string {
  if (count === null) return 'No count in this snapshot'
  return `${count} ${count === 1 ? 'story' : 'stories'}`
}

export function MediaBiasChartView({ chart }: { chart: MediaBiasChart }) {
  const { directory, snapshotDate, leanSplit } = chart
  const maxCount = Math.max(
    0,
    ...directory.sections.flatMap((section) =>
      section.outlets.map((outlet) => outlet.storyCount ?? 0),
    ),
  )
  const leanRows = [
    { leaning: 'left' as const, label: 'Left' },
    { leaning: 'center' as const, label: 'Centre' },
    { leaning: 'right' as const, label: 'Right' },
  ]

  return (
    <div
      data-bias-chart
      className="mx-auto min-h-screen max-w-6xl px-4 py-10 lg:px-6"
    >
      <Link
        href="/"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to the stories
      </Link>

      <h1 className="mb-3 text-2xl font-bold tracking-tight md:text-3xl">
        Media bias chart
      </h1>
      <p className="mb-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        This chart shows the {directory.totalOutlets} news outlets NeutralWire
        tracks, grouped as left, centre and right. Each outlet shows how many
        stories we hold for it in the latest snapshot and links to its outlet
        page.
      </p>
      <p className="mb-2 max-w-3xl text-xs leading-relaxed text-muted-foreground">
        The top bar is the share of story-lean mentions in this snapshot: each
        story adds one mention for each lean present among its outlets. Stories
        with no lean label are left out. Shares add to 100 after rounding.{' '}
        <Link href="/method" className="font-semibold underline underline-offset-2">
          How we count
        </Link>
        .
      </p>
      <p className="mb-6 text-xs leading-relaxed text-muted-foreground">
        Labels are a rough grouping of an outlet&apos;s general editorial
        stance. They are not a rating of quality or truth. Read the{' '}
        <a href="#method" className="underline">
          method note
        </a>
        .
      </p>

      <div
        className="rounded-2xl border border-border bg-card/40 p-4"
        data-split-check
        data-split-total={leanSplit.total}
        data-split-left-percent={leanSplit.percents.left}
        data-split-center-percent={leanSplit.percents.center}
        data-split-right-percent={leanSplit.percents.right}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold">
            <Users className="h-4 w-4 text-muted-foreground" aria-hidden />
            Story-lean split in this snapshot
          </h2>
          <span className="text-xs font-medium text-muted-foreground">
            {leanSplit.storyCount} {leanSplit.storyCount === 1 ? 'story' : 'stories'} ·{' '}
            {leanSplit.total} mentions
          </span>
        </div>
        <div
          className="flex h-4 w-full overflow-hidden rounded-full ring-1 ring-border"
          aria-hidden="true"
        >
          <div
            className="bg-blue-500"
            style={{ width: `${leanSplit.percents.left}%` }}
          />
          <div
            className="bg-zinc-400"
            style={{ width: `${leanSplit.percents.center}%` }}
          />
          <div
            className="bg-red-500"
            style={{ width: `${leanSplit.percents.right}%` }}
          />
        </div>
        {leanSplit.total === 0 ? (
          <p className="mt-3 text-xs text-muted-foreground">
            No story-lean mentions in this snapshot.
          </p>
        ) : null}
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {leanRows.map((row) => {
            const style = SECTION_STYLE[row.leaning]
            return (
              <div
                key={row.leaning}
                className="rounded-xl border border-border bg-background/60 p-2"
              >
                <div
                  className={`flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase tracking-wider ${style.text}`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${style.dot}`}
                    aria-hidden
                  />
                  {row.label}
                </div>
                <div className="mt-0.5 text-xl font-bold">
                  {leanSplit.percents[row.leaning]}%
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {leanSplit.counts[row.leaning]}{' '}
                  {leanSplit.counts[row.leaning] === 1 ? 'mention' : 'mentions'}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="mt-8 grid gap-5 lg:grid-cols-3">
        {directory.sections.map((section) => {
          const style = SECTION_STYLE[section.leaning]
          return (
            <section
              key={section.leaning}
              data-chart-section={section.leaning}
              aria-labelledby={`chart-${section.leaning}`}
              className={`rounded-2xl border border-border border-t-4 bg-card/40 p-4 ${style.border}`}
            >
              <h2
                id={`chart-${section.leaning}`}
                className="flex items-center gap-2 text-base font-bold"
              >
                <span
                  className={`h-2 w-2 rounded-full ${style.dot}`}
                  aria-hidden
                />
                <span className={style.text}>{section.label}</span>
                <span className="ml-auto text-xs font-medium text-muted-foreground">
                  {section.total} {section.total === 1 ? 'outlet' : 'outlets'}
                </span>
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Sorted by stories in this snapshot, biggest first.
              </p>
              {section.outlets.length === 0 ? (
                <p className="mt-4 text-sm text-muted-foreground">
                  No outlets in this section in the current list.
                </p>
              ) : (
                <ul className="mt-3 space-y-1">
                  {section.outlets.map((outlet) => {
                    const count = outlet.storyCount
                    const width =
                      count && maxCount > 0
                        ? Math.max(3, Math.round((count / maxCount) * 100))
                        : 0
                    return (
                      <li
                        key={outlet.id}
                        data-outlet-row
                        data-outlet-slug={outlet.slug}
                        data-outlet-count={
                          count === null ? 'unknown' : String(count)
                        }
                        className="rounded-lg px-2 py-1.5 hover:bg-muted/50"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <Link
                            href={`/outlet/${outlet.slug}`}
                            className="min-w-0 break-words text-sm font-semibold leading-snug hover:underline"
                          >
                            {outlet.name}
                          </Link>
                          <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold tabular-nums text-muted-foreground">
                            {storyCountLabel(count)}
                          </span>
                        </div>
                        {count !== null ? (
                          <div
                            className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted"
                            aria-hidden="true"
                          >
                            <div
                              className={`h-full rounded-full ${style.bar}`}
                              style={{ width: `${width}%` }}
                            />
                          </div>
                        ) : null}
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          )
        })}
      </div>

      <section
        id="method"
        data-method-note
        aria-labelledby="method-heading"
        className="mt-10 rounded-2xl border border-border bg-muted/20 p-5"
      >
        <h2
          id="method-heading"
          className="mb-3 flex items-center gap-2.5 text-lg font-bold"
        >
          <Scale className="h-5 w-5 text-foreground/70" aria-hidden />
          How this chart is made
        </h2>
        <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            The lean labels come from our own data: one public file,{' '}
            <code className="rounded bg-muted px-1 py-0.5 text-xs">
              src/lib/news-sources.ts
            </code>
            , in our GitHub repository. Each outlet is set by hand to left,
            centre or right and is roughly calibrated against public AllSides
            and Media Bias/Fact Check ratings.
          </p>
          <p>
            A label is a rough grouping, not a rating of quality, accuracy or
            truth. It describes the outlet&apos;s general editorial stance, not
            the facts of a single story. Outlets on all sides can report the
            same facts, and one side can report a detail the others missed.
          </p>
          <p>
            The outlet sections below show the {directory.totalOutlets} outlets in
            our snapshot, not every outlet that exists. Snapshot date:{' '}
            <strong className="font-semibold text-foreground">
              <span data-snapshot-date>{snapshotDate}</span>
            </strong>
            . Story counts show how many stories in this snapshot include an
            article from that outlet. A count of 0 means no story in this
            snapshot includes that outlet, not that the outlet is new or
            unused.
          </p>
          <p>
            The top split uses the share of story-lean mentions: one mention
            for each lean present among a story&apos;s outlets. Stories with no
            lean label are left out. Shares add to 100 after rounding.{' '}
            <Link href="/method" className="font-semibold underline underline-offset-2">
              How we count
            </Link>
            .
          </p>
        </div>
      </section>

      <div className="mt-8 flex flex-wrap gap-3 text-sm">
        <Link
          href="/"
          className="rounded-md bg-primary px-3 py-2 font-semibold text-primary-foreground hover:opacity-90"
        >
          Open today&apos;s stories
        </Link>
        <Link
          href="/outlets"
          className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          All outlets
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </Link>
        <Link
          href="/compare"
          className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden />
          Compare two outlets
        </Link>
        <Link
          href="/free-ground-news-alternative"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Free Ground News alternative
        </Link>
      </div>
    </div>
  )
}

export default function MediaBiasChartPage() {
  return <MediaBiasChartView chart={readChart()} />
}
