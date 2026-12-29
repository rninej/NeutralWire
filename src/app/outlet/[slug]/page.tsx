import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, Calendar, ExternalLink, Scale } from 'lucide-react'
import { NEWS_SOURCES } from '@/lib/news-sources'
import { readStaticJson, readStoryIndex } from '@/lib/static-data'
import { STORY_PAGE_LIMIT, selectNewestStoryPages } from '@/lib/story-pages'
import { SITE_NAME } from '@/lib/site'
import {
  buildOutletFaq,
  buildOutletGroupedStoriesFromList,
  buildOutletPageData,
  buildOutletStoryList,
  normalizeOutlets,
  outletPageHref,
  OUTLET_EVIDENCE_PARTNER_THRESHOLD,
  OUTLET_LEANING_LABELS,
  RECENT_OUTLET_STORIES,
  type OutletPageData,
} from '@/lib/outlet-pages'
import { buildOutletSlugs } from '@/lib/outlet-slugs'
import type { OpenDataSource } from '@/lib/open-data-schema'
import type { ComparePair } from '@/lib/compare-pages'
import { readCompareData } from '@/lib/compare-data'
import { readReportsData } from '@/lib/reports-data'
import { utcDateKey } from '@/lib/reports-core.mjs'
import { splitPercentages } from '@/lib/lean-split.mjs'

export const dynamic = 'force-static'
export const dynamicParams = false
export const revalidate = false

const SECTION_META = {
  left: { dot: 'bg-blue-500', text: 'text-blue-600 dark:text-blue-400' },
  center: { dot: 'bg-zinc-400', text: 'text-zinc-600 dark:text-zinc-400' },
  right: { dot: 'bg-red-500', text: 'text-red-600 dark:text-red-400' },
} as const

export function readOutletsAndStories(): { outlets: unknown; stories: unknown } {
  const openData = readStaticJson<OpenDataSource>('open-data.json')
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
  const allStories = Array.isArray(openData?.stories) ? openData.stories : undefined
  const builtIds = new Set(
    selectNewestStoryPages(readStoryIndex(), STORY_PAGE_LIMIT).map((story) => story.id),
  )
  const stories =
    allStories && builtIds.size > 0
      ? allStories.filter((story) => {
          const id = (story as { id?: unknown } | null)?.id
          return typeof id === 'string' && builtIds.has(id)
        })
      : allStories
  return { outlets, stories }
}

export function generateStaticParams() {
  const { outlets } = readOutletsAndStories()
  const slugs = buildOutletSlugs(normalizeOutlets(outlets))
  return [...slugs.values()].map((slug) => ({ slug }))
}

interface OutletProps {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: OutletProps): Promise<Metadata> {
  const { slug } = await params
  const { outlets, stories } = readOutletsAndStories()
  const data = buildOutletPageData(outlets, stories, slug)
  if (!data) return {}
  const count = data.storyCount ?? 0
  const title = `Is ${data.name} left, centre or right? Coverage data — ${SITE_NAME}`
  const description = `${data.name} is labelled ${data.label} in NeutralWire data. Country: ${
    data.country || 'not listed'
  }. We counted ${count} ${count === 1 ? 'story' : 'stories'} for ${data.name}. See the coverage evidence and how the label is decided.`
  return {
    title,
    description,
    alternates: {
      canonical: `/outlet/${slug}`,
      types: { 'application/rss+xml': `/feed/outlet/${slug}.xml` },
    },
    openGraph: {
      title: `Is ${data.name} left, centre or right?`,
      description,
      type: 'article',
      url: `/outlet/${slug}`,
      siteName: SITE_NAME,
    },
  }
}

function formatDate(ms: number | null): string {
  if (ms === null) return 'Date not in this snapshot'
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) return 'Date not in this snapshot'
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export function OutletPageView({
  data,
  comparePairs = [],
  reportDate = null,
  page = 1,
}: {
  data: OutletPageData
  comparePairs?: ComparePair[]
  reportDate?: string | null
  page?: number
}) {
  const meta = SECTION_META[data.leaning]
  const grouped = buildOutletGroupedStoriesFromList(data.allStories ?? [], page)
  const evidence = data.evidence
  const topPairs = comparePairs.slice(0, 5)
  const faq = buildOutletFaq(data)
  const faqJsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faq.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  }).replace(/</g, '\\u003c')
  const reportHref = reportDate ? `/reports/${reportDate}` : '/reports'
  const reportLabel = reportDate
    ? `Daily report for ${new Date(`${reportDate}T00:00:00Z`).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      })}`
    : 'Daily coverage reports'
  const countLine =
    data.storyCount === null
      ? `${data.name} is labelled ${data.label} by NeutralWire. Its story count is not in this snapshot.`
      : `${data.name} is labelled ${data.label} by NeutralWire. It has ${data.storyCount} ${data.storyCount === 1 ? 'story' : 'stories'} in our data, showing the most recent ${RECENT_OUTLET_STORIES}.`
  const partnerLeanCounts = {
    left: evidence.partnerLeans.left.storyCount,
    center: evidence.partnerLeans.center.storyCount,
    right: evidence.partnerLeans.right.storyCount,
  }
  const partnerLeanTotal =
    partnerLeanCounts.left + partnerLeanCounts.center + partnerLeanCounts.right
  const partnerLeanPercents = splitPercentages(partnerLeanCounts)

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen max-w-3xl px-4 py-10 outline-none lg:px-6">
      <Link
        href="/outlets"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        All outlets
      </Link>

      <div className="mb-2 flex flex-wrap items-center gap-2.5">
        <h1 className="text-2xl font-bold tracking-tight">{data.name}</h1>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border border-border px-2 py-0.5 text-xs font-semibold ${meta.text}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} aria-hidden />
          {data.label}
        </span>
      </div>

      <p className="mb-2 text-sm leading-relaxed text-muted-foreground">{countLine}</p>
      <p className="mb-6 text-xs leading-relaxed text-muted-foreground">
        The label describes the outlet&apos;s general editorial lean, not the
        truth of a single story.{' '}
        {data.homepage ? (
          <a
            href={data.homepage}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 underline"
          >
            Visit {data.name}&apos;s website
            <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
        ) : (
          'No website link on file.'
        )}
      </p>

      <h2 className="mb-3 flex items-center gap-2 text-lg font-bold">
        <Calendar className="h-4 w-4 text-muted-foreground" aria-hidden />
        Most recent stories
      </h2>

      {data.recentStories.length === 0 ? (
        <p className="rounded-xl border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
          {data.hasStoryCounts
            ? `No stories from ${data.name} are in the latest snapshot.`
            : `Story list is not in this build snapshot.`}
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {data.recentStories.map((story) => (
            <li key={story.id} className="px-4 py-3">
              <Link
                href={`/story/${encodeURIComponent(story.id)}`}
                className="text-sm font-semibold leading-snug hover:underline"
              >
                {story.title}
              </Link>
              <div className="mt-1 text-xs text-muted-foreground">{formatDate(story.latestSeen)}</div>
            </li>
          ))}
        </ul>
      )}

      <section
        data-outlet-evidence
        data-evidence-stories={evidence.storyCount}
        data-evidence-ten-partners={evidence.tenPlusPartners}
        aria-labelledby="outlet-evidence-heading"
        className="mt-8 rounded-2xl border border-border bg-card/40 p-5"
      >
        <h2 id="outlet-evidence-heading" className="mb-1 text-lg font-bold">
          The evidence
        </h2>
        <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
          We counted{' '}
          <strong className="font-semibold text-foreground" data-evidence-story-count>
            {evidence.storyCount}
          </strong>{' '}
          {evidence.storyCount === 1 ? 'story' : 'stories'} for {data.name} in
          the newest {data.snapshotStoryCount || 0} stories in our snapshot.
        </p>

        <h3 className="mb-1 text-sm font-bold">
          Share of partner-lean mentions
        </h3>
        <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
          Partners are the other outlets in the same story group. Each story
          adds one mention for each lean present among its partners. Stories
          with no partner lean are left out. Shares add to 100 after rounding.{' '}
          <Link href="/method" className="font-semibold underline underline-offset-2">
            How we count
          </Link>
          .
        </p>
        <div
          className="space-y-3"
          data-split-check
          data-split-total={partnerLeanTotal}
          data-split-left-percent={partnerLeanPercents.left}
          data-split-center-percent={partnerLeanPercents.center}
          data-split-right-percent={partnerLeanPercents.right}
        >
          {(['left', 'center', 'right'] as const).map((lean) => {
            const row = evidence.partnerLeans[lean]
            return (
              <div
                key={lean}
                data-evidence-lean={lean}
                data-evidence-lean-stories={row.storyCount}
                data-evidence-lean-percent={row.sharePercent}
              >
                <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <span className="font-semibold">{OUTLET_LEANING_LABELS[lean]}</span>
                  <span className="text-xs text-muted-foreground">
                    <strong className="font-semibold text-foreground">
                      {row.sharePercent}%
                    </strong>{' '}
                    of mentions ({row.storyCount}{' '}
                    {row.storyCount === 1 ? 'mention' : 'mentions'})
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full ${
                      lean === 'left'
                        ? 'bg-blue-500'
                        : lean === 'center'
                          ? 'bg-zinc-500'
                          : 'bg-red-500'
                    }`}
                    style={{ width: `${row.sharePercent}%` }}
                  />
                </div>
              </div>
            )
          })}
        </div>

        <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
          <strong className="font-semibold text-foreground" data-evidence-ten-partner-count>
            {evidence.tenPlusPartners}
          </strong>{' '}
          {evidence.tenPlusPartners === 1 ? 'outlet' : 'outlets'} shared at
          least {OUTLET_EVIDENCE_PARTNER_THRESHOLD} stories with {data.name}.
        </p>
      </section>

      <section data-outlet-compares className="mt-8">
        <h2 className="mb-2 text-lg font-bold">
          Compare {data.name} with another outlet
        </h2>
        <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
          These pages show stories that both outlets covered in the last
          snapshot, with their headlines side by side.
        </p>
        {topPairs.length === 0 ? (
          <p className="rounded-xl border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
            No compare pages for {data.name} in this snapshot yet.{' '}
            <Link href="/compare" className="underline">
              All comparisons
            </Link>
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {topPairs.map((pair) => (
              <li key={pair.key} data-compare-link={pair.key} className="px-4 py-3">
                <Link
                  href={`/compare/${pair.key}`}
                  className="text-sm font-semibold hover:underline"
                >
                  {pair.a.name} vs {pair.b.name} coverage
                </Link>
                <div className="mt-1 text-xs text-muted-foreground">
                  {pair.sharedCount} shared {pair.sharedCount === 1 ? 'story' : 'stories'}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        data-outlet-faq
        aria-labelledby="outlet-faq-heading"
        className="mt-8"
      >
        <h2 id="outlet-faq-heading" className="mb-3 text-lg font-bold">
          Frequently asked questions
        </h2>
        <div className="space-y-4">
          {faq.map((item) => (
            <div key={item.question} data-outlet-faq-item className="rounded-xl border border-border p-4">
              <h3 className="text-sm font-bold">{item.question}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {item.answer}
              </p>
            </div>
          ))}
        </div>
      </section>

      <div className="mt-8 flex flex-wrap gap-3 text-sm">
        <Link
          href="/outlets"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          All outlets
        </Link>
        <Link
          href={reportHref}
          data-outlet-report-link
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          {reportLabel}
        </Link>
        <Link
          href="/"
          className="rounded-md bg-primary px-3 py-2 font-semibold text-primary-foreground hover:opacity-90"
        >
          Open today&apos;s stories
        </Link>
      </div>

      <div className="mt-10 rounded-xl border border-border bg-muted/20 p-4">
        <div className="mb-2 flex items-center gap-2 text-sm font-bold">
          <Scale className="h-4 w-4" aria-hidden />
          How the label works
        </div>
        <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
          Each outlet gets one label in{' '}
          <code className="rounded bg-muted px-1 py-0.5 text-xs">src/lib/news-sources.ts</code>{' '}
          in the repository. Labels are set by hand and are roughly calibrated
          against public AllSides and Media Bias/Fact Check ratings. They are
          an editorial judgement, not a fact.
        </p>
        <Link href="/about" className="text-sm underline">
          Read how NeutralWire works
        </Link>
      </div>

      {grouped.totalStories > 0 ? (
        <section
          data-outlet-story-groups
          aria-labelledby="outlet-all-stories-heading"
          className="mt-10"
        >
          <h2 id="outlet-all-stories-heading" className="mb-1 text-lg font-bold">
            All stories from {data.name}
          </h2>
          <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
            {grouped.totalStories}{' '}
            {grouped.totalStories === 1 ? 'story' : 'stories'}, newest first,
            grouped by day. Page {grouped.page} of {grouped.totalPages}.
          </p>
          <div className="space-y-5">
            {grouped.groups.map((group) => (
              <div
                key={group.date || 'no-date'}
                data-outlet-story-date={group.date || 'unknown'}
              >
                <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  {group.humanDate}
                </h3>
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {group.stories.map((story) => (
                    <li
                      key={story.id}
                      data-outlet-story={story.id}
                      className="px-3 py-1.5 text-sm"
                    >
                      <Link
                        href={`/story/${encodeURIComponent(story.id)}`}
                        className="font-medium leading-snug hover:underline"
                      >
                        {story.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          {grouped.totalPages > 1 ? (
            <nav
              aria-label={`All stories from ${data.name} pages`}
              data-outlet-pagination
              className="mt-4 flex flex-wrap items-center gap-2 text-xs"
            >
              {grouped.page > 1 ? (
                <Link
                  href={outletPageHref(data.slug, grouped.page - 1)}
                  rel="prev"
                  className="rounded-md border border-border px-2.5 py-1 font-medium hover:bg-muted"
                >
                  Previous
                </Link>
              ) : null}
              {Array.from({ length: grouped.totalPages }, (_, index) => index + 1).map(
                (n) =>
                  n === grouped.page ? (
                    <span
                      key={n}
                      aria-current="page"
                      className="rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground"
                    >
                      {n}
                    </span>
                  ) : (
                    <Link
                      key={n}
                      href={outletPageHref(data.slug, n)}
                      className="rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted"
                    >
                      {n}
                    </Link>
                  ),
              )}
              {grouped.page < grouped.totalPages ? (
                <Link
                  href={outletPageHref(data.slug, grouped.page + 1)}
                  rel="next"
                  className="rounded-md border border-border px-2.5 py-1 font-medium hover:bg-muted"
                >
                  Next
                </Link>
              ) : null}
            </nav>
          ) : null}
        </section>
      ) : null}

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: faqJsonLd }}
      />
    </main>
  )
}

export default async function OutletPage({ params }: OutletProps) {
  const { slug } = await params
  const { outlets, stories } = readOutletsAndStories()
  const data = buildOutletPageData(outlets, stories, slug)
  if (!data) notFound()
  const comparePairs = readCompareData().pairsByOutletId.get(data.id) ?? []
  let reportDate: string | null = null
  if (data.evidence.latestSeen) {
    const key = utcDateKey(data.evidence.latestSeen)
    if (readReportsData().days.some((day) => day.date === key)) reportDate = key
  }
  return (
    <OutletPageView data={data} comparePairs={comparePairs} reportDate={reportDate} />
  )
}

// Re-export for tests that want to build the same data from sample inputs.
export { buildOutletStoryList }
