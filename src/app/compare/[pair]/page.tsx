import type { Metadata } from 'next'
import Link from '@/components/no-prefetch-link'
import { notFound } from 'next/navigation'
import { ArrowLeft, ArrowLeftRight, ListChecks, Scale } from 'lucide-react'
import { readCompareData } from '@/lib/compare-data'
import { CompareEmbedBox } from '@/components/compare-embed-box'
import type { ComparePageData } from '@/lib/compare-pages'
import { SITE_NAME } from '@/lib/site'

export const dynamic = 'force-static'
export const dynamicParams = false
export const revalidate = false

const SITE_URL = 'https://neutralwire.org'
const SECTION_ICON = 'mt-1 h-5 w-5 shrink-0 text-foreground/70'

interface CompareProps {
  params: Promise<{ pair: string }>
}

export function generateStaticParams() {
  return readCompareData().pairs.map((pair) => ({ pair: pair.key }))
}

export function buildComparePageMetadata(page: ComparePageData): {
  title: string
  description: string
  canonical: string
} {
  const a = page.a
  const b = page.b
  const title = `${a.name} vs ${b.name} coverage: ${page.sharedCount} shared stories — ${SITE_NAME}`
  const description = `Compare ${a.name} and ${b.name} coverage side by side. Both outlets covered ${page.sharedCount} of the same stories in the last ${page.snapshotStoryCount} stories in our snapshot.`
  return { title, description, canonical: `/compare/${page.key}` }
}

export async function generateMetadata({ params }: CompareProps): Promise<Metadata> {
  const { pair } = await params
  const page = readCompareData().pageByKey.get(pair)
  if (!page) return {}
  const fields = buildComparePageMetadata(page)
  return {
    title: fields.title,
    description: fields.description,
    alternates: {
      canonical: fields.canonical,
      types: { 'application/rss+xml': `/feed/compare/${page.key}.xml` },
    },
    openGraph: {
      title: `${page.a.name} vs ${page.b.name} coverage`,
      description: fields.description,
      type: 'article',
      url: fields.canonical,
      siteName: SITE_NAME,
    },
  }
}

function jsonLdFor(page: ComparePageData): string {
  const canonical = `${SITE_URL}/compare/${page.key}`
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: `${page.a.name} vs ${page.b.name} coverage`,
    description: page.a.name + ' and ' + page.b.name + ' shared stories in the NeutralWire snapshot',
    url: canonical,
    about: [page.a, page.b].map((outlet) => ({
      '@type': 'NewsMediaOrganization',
      name: outlet.name,
      url: `${SITE_URL}/outlet/${outlet.slug}`,
    })),
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: page.sharedCount,
      itemListElement: page.stories.map((story, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: story.title,
        url: `${SITE_URL}/story/${encodeURIComponent(story.id)}`,
      })),
    },
  }
  return JSON.stringify(ld).replace(/</g, '\\u003c')
}

export function ComparePairView({ page }: { page: ComparePageData }) {
  const a = page.a
  const b = page.b
  const shown = page.stories.length
  const countLabel = page.sharedCount === 1 ? 'story' : 'stories'
  const storyLabel = shown === 1 ? 'story' : 'stories'
  const showingLine =
    shown < page.sharedCount
      ? `Showing the ${shown} newest shared ${storyLabel} of ${page.sharedCount}.`
      : `Showing all ${shown} shared ${storyLabel}.`

  return (
    <main
      id="main-content"
      tabIndex={-1}
      data-compare-pair={page.key}
      className="mx-auto min-h-screen max-w-4xl px-4 py-10 outline-none lg:px-6"
    >
      <Link
        href="/compare"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        All outlet comparisons
      </Link>

      <h1 className="mb-3 text-2xl font-bold tracking-tight md:text-3xl">
        {a.name} vs {b.name} coverage
      </h1>
      <p className="mb-4 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        {a.name} and {b.name} both covered{' '}
        <strong className="font-semibold text-foreground" data-shared-count>
          {page.sharedCount}
        </strong>{' '}
        of the same {countLabel} in the last {page.snapshotStoryCount} stories
        in our snapshot. Read their headlines side by side below.
      </p>

      <div className="mb-6 grid gap-3 sm:grid-cols-2">
        {[a, b].map((outlet, index) => (
          <div
            key={outlet.id}
            data-compare-outlet={outlet.slug}
            className="rounded-xl border border-border bg-card/40 p-4"
          >
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {index === 0 ? 'Outlet A' : 'Outlet B'}
            </div>
            <Link
              href={`/outlet/${outlet.slug}`}
              className="mt-1 inline-block text-lg font-bold hover:underline"
            >
              {outlet.name}
            </Link>
            <p className="mt-1 text-sm text-muted-foreground">
              Lean: <strong className="font-semibold text-foreground">{outlet.label}</strong>
            </p>
            <p className="text-sm text-muted-foreground">
              Country: <strong className="font-semibold text-foreground">{outlet.country || 'Not listed'}</strong>
            </p>
          </div>
        ))}
      </div>

      <h2 className="mb-2 flex items-center gap-2 text-lg font-bold">
        <ListChecks className="h-5 w-5 text-muted-foreground" aria-hidden />
        Shared stories
      </h2>
      <p className="mb-3 text-xs leading-relaxed text-muted-foreground">{showingLine}</p>

      {shown === 0 ? (
        <p className="rounded-xl border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
          No shared stories are in this snapshot.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {page.stories.map((story) => (
            <li key={story.id} data-shared-story={story.id} className="p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {a.name}
                  </div>
                  <p className="text-sm font-semibold leading-snug">
                    {story.headlineA || 'Headline not in this snapshot'}
                  </p>
                </div>
                <div>
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {b.name}
                  </div>
                  <p className="text-sm font-semibold leading-snug">
                    {story.headlineB || 'Headline not in this snapshot'}
                  </p>
                </div>
              </div>
              <Link
                href={`/story/${encodeURIComponent(story.id)}`}
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium underline"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden />
                Open story page: {story.title}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <section
        id="method"
        data-method-note
        aria-labelledby="compare-method-heading"
        className="mt-10 rounded-2xl border border-border bg-muted/20 p-5"
      >
        <h2
          id="compare-method-heading"
          className="mb-3 flex items-center gap-2.5 text-lg font-bold"
        >
          <Scale className="h-5 w-5 text-foreground/70" aria-hidden />
          How this page is made
        </h2>
        <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            This compares the snapshot of the last {page.snapshotStoryCount}{' '}
            stories. It is not a rating of either outlet.
          </p>
          <p>
            The count shows stories where both {a.name} and {b.name} have an
            article in this snapshot. It does not measure quality, accuracy or
            truth, and it does not say which outlet is better.
          </p>
          <p>
            Lean labels describe an outlet&apos;s general editorial stance, not
            a single story. Outlets on all sides can report the same facts. For
            the lean-split rule used across the site, read{' '}
            <Link href="/method" className="font-semibold underline underline-offset-2">
              How we count
            </Link>
            .
          </p>
        </div>
      </section>

      <CompareEmbedBox pair={page} />

      <div className="mt-8 flex flex-wrap gap-3 text-sm">
        <Link
          href={`/outlet/${a.slug}`}
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          {a.name} page
        </Link>
        <Link
          href={`/outlet/${b.slug}`}
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          {b.name} page
        </Link>
        <Link
          href="/compare"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          All comparisons
        </Link>
        <Link
          href="/media-bias-chart"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Media bias chart
        </Link>
      </div>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdFor(page) }}
      />
    </main>
  )
}

export default async function ComparePairPage({ params }: CompareProps) {
  const { pair } = await params
  const page = readCompareData().pageByKey.get(pair)
  if (!page) notFound()
  return <ComparePairView page={page} />
}
