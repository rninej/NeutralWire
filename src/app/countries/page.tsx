import type { Metadata } from 'next'
import Link from 'next/link'
import { readHubCatalog, type CountryHub } from '@/lib/hubs-data'
import { formatHubDate } from '@/components/hub-sections'
import { SITE_NAME } from '@/lib/site'

export const dynamic = 'force-static'
export const revalidate = false

const SITE_URL = 'https://neutralwire.org'

export const metadata: Metadata = {
  title: `News coverage by country — outlets, stories and lean split — ${SITE_NAME}`,
  description:
    'Browse news coverage by country on NeutralWire. Each country hub shows outlet and story counts, the left, centre and right split, top compare pairs and latest stories.',
  alternates: { canonical: '/countries' },
  openGraph: {
    title: 'News coverage by country',
    description:
      'Country hubs with outlet counts, story counts, lean split and latest coverage from NeutralWire data.',
    type: 'website',
    url: '/countries',
    siteName: SITE_NAME,
  },
}

export function CountriesIndexView({ countries }: { countries: CountryHub[] }) {
  const rows = [...countries].sort((a, b) => {
    if (a.latestSeen !== b.latestSeen) return b.latestSeen - a.latestSeen
    if (a.storyCount !== b.storyCount) return b.storyCount - a.storyCount
    return a.slug.localeCompare(b.slug)
  })
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'News coverage by country',
    description: 'Every NeutralWire country hub with outlet and story counts.',
    url: `${SITE_URL}/countries`,
    hasPart: rows.map((hub) => ({
      '@type': 'CollectionPage',
      name: `${hub.name} news coverage by outlet`,
      url: `${SITE_URL}${hub.pagePath}`,
    })),
  }).replace(/</g, '\\u003c')

  return (
    <div
      data-countries-index
      data-country-count={rows.length}
      className="mx-auto min-h-screen max-w-4xl px-4 py-10 lg:px-6"
    >
      <Link
        href="/"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        ← NeutralWire
      </Link>

      <h1 className="mb-3 text-2xl font-bold tracking-tight md:text-3xl">
        News coverage by country
      </h1>
      <p className="mb-6 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        {rows.length} country {rows.length === 1 ? 'hub' : 'hubs'} built from the
        outlets in NeutralWire data. Countries with the newest coverage are
        listed first. Each hub shows its outlet count, story count, left,
        centre and right split, top compare pairs and latest stories. Splits
        are shares of story-lean mentions and add to 100 after rounding.{' '}
        <Link href="/method" className="font-semibold underline underline-offset-2">
          How we count
        </Link>
      </p>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
          No country data is in this snapshot yet.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {rows.map((hub) => (
            <li
              key={hub.slug}
              data-country-row={hub.slug}
              data-story-count={hub.storyCount}
              data-outlet-count={hub.outletCount}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <Link
                  href={hub.pagePath}
                  className="text-sm font-bold hover:underline"
                >
                  {hub.name} news coverage
                </Link>
                <p
                  data-split-check
                  data-split-total={hub.leanSplit.total}
                  data-split-left-percent={hub.leanSplit.percents.left}
                  data-split-center-percent={hub.leanSplit.percents.center}
                  data-split-right-percent={hub.leanSplit.percents.right}
                  className="mt-1 text-xs text-muted-foreground"
                >
                  {hub.outletCount} {hub.outletCount === 1 ? 'outlet' : 'outlets'} ·{' '}
                  {hub.storyCount} {hub.storyCount === 1 ? 'story' : 'stories'} ·{' '}
                  {hub.leanSplit.percents.left}% left ·{' '}
                  {hub.leanSplit.percents.center}% centre ·{' '}
                  {hub.leanSplit.percents.right}% right · latest{' '}
                  {formatHubDate(hub.latestSeen)}
                </p>
              </div>
              <span className="whitespace-nowrap rounded-md bg-muted/60 px-2 py-1 text-xs font-semibold text-muted-foreground">
                {hub.storyCount} {hub.storyCount === 1 ? 'story' : 'stories'}
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-8 flex flex-wrap gap-3 text-sm">
        <Link
          href="/topics"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Browse by topic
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

export default function CountriesIndexPage() {
  return <CountriesIndexView countries={readHubCatalog().countries} />
}
