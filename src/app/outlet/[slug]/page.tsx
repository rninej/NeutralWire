import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, Calendar, ExternalLink, Scale } from 'lucide-react'
import { NEWS_SOURCES } from '@/lib/news-sources'
import { readStaticJson, readStoryIndex } from '@/lib/static-data'
import { STORY_PAGE_LIMIT, selectNewestStoryPages } from '@/lib/story-pages'
import { SITE_NAME } from '@/lib/site'
import {
  buildOutletPageData,
  buildOutletStoryList,
  getOutletBySlug,
  normalizeOutlets,
  RECENT_OUTLET_STORIES,
  type OutletPageData,
} from '@/lib/outlet-pages'
import { buildOutletSlugs } from '@/lib/outlet-slugs'
import type { OpenDataSource } from '@/lib/open-data-schema'
import type { ComparePair } from '@/lib/compare-pages'
import { readCompareData } from '@/lib/compare-data'

export const dynamic = 'force-static'
export const dynamicParams = false
export const revalidate = false

const SECTION_META = {
  left: { dot: 'bg-blue-500', text: 'text-blue-600 dark:text-blue-400' },
  center: { dot: 'bg-zinc-400', text: 'text-zinc-600 dark:text-zinc-400' },
  right: { dot: 'bg-red-500', text: 'text-red-600 dark:text-red-400' },
} as const

function readOutletsAndStories(): { outlets: unknown; stories: unknown } {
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
  const { outlets } = readOutletsAndStories()
  const outlet = getOutletBySlug(outlets, slug)
  if (!outlet) return {}
  const title = `${outlet.name} news: ${outlet.label} bias label and recent stories — ${SITE_NAME}`
  const description = `${outlet.name} is labelled ${outlet.label} by NeutralWire. Read the most recent ${outlet.name} stories and compare left, centre and right coverage of each story.`
  return {
    title,
    description,
    alternates: { canonical: `/outlet/${slug}` },
    openGraph: {
      title: `${outlet.name} — ${outlet.label} bias label and recent stories`,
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
}: {
  data: OutletPageData
  comparePairs?: ComparePair[]
}) {
  const meta = SECTION_META[data.leaning]
  const countLine =
    data.storyCount === null
      ? `${data.name} is labelled ${data.label} by NeutralWire. Its story count is not in this snapshot.`
      : `${data.name} is labelled ${data.label} by NeutralWire. It has ${data.storyCount} ${data.storyCount === 1 ? 'story' : 'stories'} in our data, showing the most recent ${RECENT_OUTLET_STORIES}.`

  return (
    <div className="mx-auto min-h-screen max-w-3xl px-4 py-10 lg:px-6">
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

      {comparePairs.length > 0 && (
        <section data-outlet-compares className="mt-8">
          <h2 className="mb-2 text-lg font-bold">
            Compare {data.name} with another outlet
          </h2>
          <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
            These pages show stories that both outlets covered in the last
            snapshot, with their headlines side by side.
          </p>
          <ul className="divide-y divide-border rounded-xl border border-border">
            {comparePairs.map((pair) => {
              const other = pair.a.id === data.id ? pair.b : pair.a
              return (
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
              )
            })}
          </ul>
        </section>
      )}

      <div className="mt-8 flex flex-wrap gap-3 text-sm">
        <Link
          href="/outlets"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          All outlets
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
    </div>
  )
}

export default async function OutletPage({ params }: OutletProps) {
  const { slug } = await params
  const { outlets, stories } = readOutletsAndStories()
  const data = buildOutletPageData(outlets, stories, slug)
  if (!data) notFound()
  const comparePairs = readCompareData().pairsByOutletId.get(data.id) ?? []
  return <OutletPageView data={data} comparePairs={comparePairs} />
}

// Re-export for tests that want to build the same data from sample inputs.
export { buildOutletStoryList }
