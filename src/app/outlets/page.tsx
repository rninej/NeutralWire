import type { Metadata } from 'next'
import Link from '@/components/no-prefetch-link'
import { ArrowLeft, Database, ExternalLink, Scale, Users } from 'lucide-react'
import { NEWS_SOURCES } from '@/lib/news-sources'
import { readStaticJson } from '@/lib/static-data'
import { SITE_NAME } from '@/lib/site'
import {
  buildOutletDirectory,
  type DirectoryOutletInput,
  type DirectoryStoryInput,
} from '@/lib/outlets-directory'
import type { OpenDataSource } from '@/lib/open-data-schema'

export const dynamic = 'force-static'
export const revalidate = false

export const metadata: Metadata = {
  title: `News outlets NeutralWire tracks: left, centre and right — ${SITE_NAME}`,
  description:
    'See every news outlet NeutralWire tracks, grouped into left, centre and right sections by bias label, with each outlet\'s story count in the latest snapshot and a link to its site. Free and open data.',
  alternates: { canonical: '/outlets' },
  openGraph: {
    title: 'News outlets NeutralWire tracks: left, centre and right',
    description:
      'Every outlet NeutralWire tracks, grouped left, centre and right, sorted by story count in the latest snapshot.',
    type: 'article',
    url: '/outlets',
    siteName: SITE_NAME,
  },
}

const SECTION_META = {
  left: { dot: 'bg-blue-500', text: 'text-blue-600 dark:text-blue-400' },
  center: { dot: 'bg-zinc-400', text: 'text-zinc-600 dark:text-zinc-400' },
  right: { dot: 'bg-red-500', text: 'text-red-600 dark:text-red-400' },
} as const

function P({ children }: { children: React.ReactNode }) {
  return <p className="mb-3 text-sm leading-relaxed text-muted-foreground">{children}</p>
}

function storyCountLabel(count: number | null): string {
  if (count === null) return 'Story count not in this snapshot'
  if (count === 0) return '0 stories in this snapshot'
  return `${count} ${count === 1 ? 'story' : 'stories'}`
}

export default function OutletsPage() {
  const openData = readStaticJson<OpenDataSource>('open-data.json')
  const openOutlets = Array.isArray(openData?.outlets)
    ? (openData.outlets as DirectoryOutletInput[])
    : []
  const outlets: DirectoryOutletInput[] =
    openOutlets.length > 0
      ? openOutlets
      : NEWS_SOURCES.map((source) => ({
          id: source.id,
          name: source.name,
          homepage: source.homepage,
          rating: source.leaning,
          country: source.country,
        }))
  const stories = Array.isArray(openData?.stories)
    ? (openData.stories as DirectoryStoryInput[])
    : undefined

  const directory = buildOutletDirectory({ outlets, stories })

  return (
    <div className="mx-auto min-h-screen max-w-3xl px-4 py-10 lg:px-6">
      <Link
        href="/"
        className="nw-tap mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to the stories
      </Link>

      <h1 className="mb-3 text-2xl font-bold tracking-tight">
        News outlets NeutralWire tracks: left, centre and right
      </h1>
      <P>
        NeutralWire tracks {directory.totalOutlets} news outlets and gives each
        one a label: left, centre or right. This page lists every outlet in the
        current list, grouped by its label and sorted by the number of stories
        we hold for it, biggest first. The label describes the outlet&apos;s
        general editorial lean, not the truth of a single story.
      </P>
      <P>
        Each outlet name links to its own page on NeutralWire, with its recent
        stories and a small link to the outlet&apos;s own website. The same
        outlet list and labels are in the{' '}
        <Link href="/data" className="underline">
          open data
        </Link>
        . See the same list as a visual{' '}
        <Link href="/media-bias-chart" className="underline">
          media bias chart
        </Link>{' '}
        or the{' '}
        <Link href="/compare" className="underline">
          outlet comparisons
        </Link>
        .
      </P>

      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card/60 p-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Users className="h-3.5 w-3.5" aria-hidden />
            Outlets
          </div>
          <div className="mt-1 text-2xl font-bold">{directory.totalOutlets}</div>
        </div>
        {directory.sections.map((section) => {
          const meta = SECTION_META[section.leaning]
          return (
            <div key={section.leaning} className="rounded-xl border border-border bg-card/60 p-3">
              <div className={`flex items-center gap-2 text-xs font-semibold uppercase tracking-wider ${meta.text}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} aria-hidden />
                {section.label}
              </div>
              <div className="mt-1 text-2xl font-bold">{section.total}</div>
            </div>
          )
        })}
      </div>

      <P>
        {directory.hasStoryCounts ? (
          <>
            Counts show how many stories in the latest snapshot include an
            article from that outlet. A count of 0 means no story in this
            snapshot comes from that outlet, not that the outlet is new or
            unused.
          </>
        ) : (
          <>
            This build does not include the latest story snapshot, so story
            counts are not shown and each outlet says so plainly.
          </>
        )}
      </P>

      {directory.sections.map((section) => {
        const meta = SECTION_META[section.leaning]
        return (
          <section key={section.leaning} className="mt-10" aria-labelledby={`outlets-${section.leaning}`}>
            <h2
              id={`outlets-${section.leaning}`}
              className="mb-3 flex items-center gap-2.5 text-lg font-bold"
            >
              <span className={`h-2 w-2 rounded-full ${meta.dot}`} aria-hidden />
              {section.label}
              <span className="text-sm font-normal text-muted-foreground">
                {section.total} {section.total === 1 ? 'outlet' : 'outlets'}
              </span>
            </h2>
            {section.outlets.length === 0 ? (
              <P>No outlets in this section in the current list.</P>
            ) : (
              <ul className="divide-y divide-border rounded-xl border border-border">
                {section.outlets.map((outlet) => (
                  <li key={outlet.id} className="flex items-start justify-between gap-3 px-3 py-2.5">
                    <div className="min-w-0">
                      <Link
                        href={`/outlet/${outlet.slug}`}
                        className="inline-flex flex-wrap items-center gap-1 text-sm font-bold hover:underline"
                      >
                        {outlet.name}
                      </Link>
                      {outlet.homepage ? (
                        <a
                          href={outlet.homepage}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ml-2 inline-flex items-center gap-0.5 align-middle text-[11px] font-medium text-muted-foreground hover:underline"
                        >
                          Website
                          <ExternalLink className="h-3 w-3" aria-hidden />
                        </a>
                      ) : (
                        <span className="ml-2 text-[11px] text-muted-foreground">
                          No website link on file.
                        </span>
                      )}
                      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                        Bias label: {section.label} — describes the outlet&apos;s general editorial
                        lean, not a single story.
                      </p>
                    </div>
                    <span className="shrink-0 whitespace-nowrap rounded-md bg-muted/60 px-2 py-1 text-xs font-semibold text-muted-foreground">
                      {storyCountLabel(outlet.storyCount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )
      })}

      <div className="mt-10 rounded-xl border border-border bg-muted/20 p-4">
        <div className="mb-2 flex items-center gap-2 text-sm font-bold">
          <Scale className="h-4 w-4" aria-hidden />
          How the labels work
        </div>
        <P>
          Each outlet gets one label in{' '}
          <code className="rounded bg-muted px-1 py-0.5 text-xs">src/lib/news-sources.ts</code>{' '}
          in the repository. Labels are set by hand and are roughly calibrated
          against public AllSides and Media Bias/Fact Check ratings. They are
          an editorial judgement, not a fact, and anyone can open an issue to
          argue for a change.
        </P>
        <div className="flex flex-wrap gap-3 text-sm">
          <Link
            href="/"
            className="nw-tap justify-center rounded-md bg-primary px-3 py-2 font-semibold text-primary-foreground hover:opacity-90"
          >
            Open today&apos;s stories
          </Link>
          <Link
            href="/reports"
            className="nw-tap justify-center rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
          >
            Daily reports
          </Link>
          <Link
            href="/data"
            className="nw-tap justify-center gap-2 rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
          >
            <Database className="h-4 w-4" aria-hidden />
            Open data
          </Link>
        </div>
      </div>
    </div>
  )
}
