import type { Metadata } from 'next'
import Link from '@/components/no-prefetch-link'
import { ArrowLeft, ArrowLeftRight, Scale } from 'lucide-react'
import { readCompareData } from '@/lib/compare-data'
import { CompareEmbedBox } from '@/components/compare-embed-box'
import type { CompareDataset } from '@/lib/compare-pages'
import { SITE_NAME } from '@/lib/site'

export const dynamic = 'force-static'
export const revalidate = false

const SITE_URL = 'https://neutralwire.org'

export const metadata: Metadata = {
  title: `Compare news outlets: shared stories side by side — ${SITE_NAME}`,
  description:
    'See which news outlets covered the same stories in the latest NeutralWire snapshot. Compare pairs like BBC News vs Fox News coverage side by side, with headlines and links to each story.',
  alternates: { canonical: '/compare' },
  openGraph: {
    title: 'Compare news outlets: shared stories side by side',
    description:
      'Compare how pairs of news outlets covered the same stories, with their headlines side by side from the latest NeutralWire snapshot.',
    type: 'website',
    url: '/compare',
    siteName: SITE_NAME,
  },
}

export function CompareIndexView({ dataset }: { dataset: CompareDataset }) {
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Compare news outlets: shared stories side by side',
    description:
      'Compare how pairs of news outlets covered the same stories in the latest NeutralWire snapshot.',
    url: `${SITE_URL}/compare`,
    hasPart: dataset.pairs.slice(0, 100).map((pair) => ({
      '@type': 'WebPage',
      name: `${pair.a.name} vs ${pair.b.name} coverage`,
      url: `${SITE_URL}/compare/${pair.key}`,
    })),
  }).replace(/</g, '\\u003c')

  return (
    <div className="mx-auto min-h-screen max-w-4xl px-4 py-10 lg:px-6">
      <Link
        href="/media-bias-chart"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Media bias chart
      </Link>

      <h1 className="mb-3 text-2xl font-bold tracking-tight md:text-3xl">
        Compare two news outlets
      </h1>
      <p className="mb-4 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        These pages compare how pairs of news outlets covered the same stories
        in the latest NeutralWire snapshot. The pairs shared the most stories
        in the snapshot. You can read each outlet&apos;s headline side by side
        and open the story page for the full comparison.
      </p>
      <p className="mb-6 max-w-3xl text-xs leading-relaxed text-muted-foreground">
        Every page compares the snapshot of the last {dataset.snapshotStoryCount}{' '}
        stories. It is not a rating of either outlet. Pairs need at least{' '}
        {dataset.threshold} shared stories, and at most {dataset.cap} pairs are
        listed. {dataset.pairs.length} pairs are listed in this snapshot.
      </p>

      {dataset.pairs.length === 0 ? (
        <p className="rounded-xl border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
          No outlet pairs have enough shared stories in this snapshot yet.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {dataset.pairs.map((pair) => (
            <li key={pair.key} data-compare-pair-row={pair.key} className="p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <Link
                  href={`/compare/${pair.key}`}
                  className="inline-flex items-center gap-1.5 text-sm font-bold hover:underline"
                >
                  <ArrowLeftRight className="h-4 w-4 text-muted-foreground" aria-hidden />
                  {pair.a.name} vs {pair.b.name} coverage
                </Link>
                <span className="whitespace-nowrap rounded-md bg-muted/60 px-2 py-1 text-xs font-semibold text-muted-foreground">
                  {pair.sharedCount} shared {pair.sharedCount === 1 ? 'story' : 'stories'}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                <Link href={`/outlet/${pair.a.slug}`} className="underline">
                  {pair.a.name}
                </Link>{' '}
                ({pair.a.label}, {pair.a.country || 'country not listed'}) vs{' '}
                <Link href={`/outlet/${pair.b.slug}`} className="underline">
                  {pair.b.name}
                </Link>{' '}
                ({pair.b.label}, {pair.b.country || 'country not listed'})
              </p>
            </li>
          ))}
        </ul>
      )}

      <section
        id="method"
        data-method-note
        aria-labelledby="compare-index-method-heading"
        className="mt-10 rounded-2xl border border-border bg-muted/20 p-5"
      >
        <h2
          id="compare-index-method-heading"
          className="mb-3 flex items-center gap-2.5 text-lg font-bold"
        >
          <Scale className="h-5 w-5 text-foreground/70" aria-hidden />
          How these pages are made
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          This compares the snapshot of the last {dataset.snapshotStoryCount}{' '}
          stories. It is not a rating of either outlet. A pair is listed when
          both outlets have an article in at least {dataset.threshold} of the
          same stories in this snapshot. For the lean-split rule used across
          the site, read{' '}
          <Link href="/method" className="font-semibold underline underline-offset-2">
            How we count
          </Link>
          .
        </p>
      </section>

      {dataset.pairs.length > 0 && (
        <div data-compare-index-embed>
          <CompareEmbedBox pair={dataset.pairs[0]} />
        </div>
      )}

      <div className="mt-8 flex flex-wrap gap-3 text-sm">
        <Link
          href="/media-bias-chart"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Media bias chart
        </Link>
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

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd }}
      />
    </div>
  )
}

export default function CompareIndexPage() {
  return <CompareIndexView dataset={readCompareData()} />
}
