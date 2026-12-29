import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { readCountryHub, readHubCatalog, type CountryHub } from '@/lib/hubs-data'
import {
  HubStoryList,
  LeanSplit,
  OutletsByLean,
} from '@/components/hub-sections'
import { SITE_NAME } from '@/lib/site'

export const dynamic = 'force-static'
export const dynamicParams = false
export const revalidate = false

const SITE_URL = 'https://neutralwire.org'

interface CountryProps {
  params: Promise<{ slug: string }>
}

export function generateStaticParams() {
  return readHubCatalog().countries.map((hub) => ({ slug: hub.slug }))
}

export function buildCountryHubMetadata(hub: CountryHub): {
  title: string
  description: string
  canonical: string
} {
  const left = hub.leanSplit.percents.left
  const center = hub.leanSplit.percents.center
  const right = hub.leanSplit.percents.right
  return {
    title:
      `${hub.name} news coverage by outlet: ${hub.outletCount} outlets, ` +
      `${hub.storyCount} stories, ${left}% left — ${SITE_NAME}`,
    description:
      `${hub.storyCount} stories covered by ${hub.outletCount} outlets linked to ${hub.name}. ` +
      `Coverage split: ${left}% left, ${center}% centre and ${right}% right. ` +
      `See outlets by lean, top compare pairs, widest-spread stories and latest coverage.`,
    canonical: hub.pagePath,
  }
}

export async function generateMetadata({ params }: CountryProps): Promise<Metadata> {
  const { slug } = await params
  const hub = readCountryHub(slug)
  if (!hub) return {}
  const fields = buildCountryHubMetadata(hub)
  return {
    title: fields.title,
    description: fields.description,
    alternates: {
      canonical: fields.canonical,
      types: { 'application/rss+xml': hub.feedPath },
    },
    openGraph: {
      title: `${hub.name} news coverage by outlet`,
      description: fields.description,
      type: 'website',
      url: fields.canonical,
      siteName: SITE_NAME,
    },
  }
}

export function CountryHubView({ hub }: { hub: CountryHub }) {
  const left = hub.leanSplit.percents.left
  const center = hub.leanSplit.percents.center
  const right = hub.leanSplit.percents.right
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: `${hub.name} news coverage by outlet`,
    description: `${hub.storyCount} stories covered by ${hub.outletCount} outlets linked to ${hub.name}.`,
    url: `${SITE_URL}${hub.pagePath}`,
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: hub.latestStories.length,
      itemListElement: hub.latestStories.map((story, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: story.title,
        url: `${SITE_URL}/story/${encodeURIComponent(story.id)}`,
      })),
    },
  }).replace(/</g, '\\u003c')

  return (
    <div
      data-country-hub={hub.slug}
      data-outlet-count={hub.outletCount}
      data-story-count={hub.storyCount}
      data-lean-left-percent={left}
      data-lean-center-percent={center}
      data-lean-right-percent={right}
      className="mx-auto min-h-screen max-w-4xl px-4 py-10 lg:px-6"
    >
      <Link
        href="/countries"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        ← All countries
      </Link>

      <h1 className="mb-3 text-2xl font-bold tracking-tight md:text-3xl">
        {hub.name} news coverage by outlet
      </h1>
      <p className="mb-6 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        {hub.storyCount} {hub.storyCount === 1 ? 'story' : 'stories'} covered by{' '}
        {hub.outletCount} {hub.outletCount === 1 ? 'outlet' : 'outlets'} linked to{' '}
        {hub.name}. The coverage split is {left}% left, {center}% centre and{' '}
        {right}% right. Counts come from the current NeutralWire snapshot.
      </p>

      <div className="mb-8 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card/60 p-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Outlets
          </div>
          <div className="mt-1 text-2xl font-bold" data-country-outlet-count>
            {hub.outletCount}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card/60 p-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Stories
          </div>
          <div className="mt-1 text-2xl font-bold" data-country-story-count>
            {hub.storyCount}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card/60 p-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Left share
          </div>
          <div className="mt-1 text-2xl font-bold">{left}%</div>
        </div>
      </div>

      <LeanSplit split={hub.leanSplit} storyCount={hub.storyCount} />

      <OutletsByLean
        outlets={hub.outlets}
        heading={`${hub.name} outlets by lean`}
        note="Each outlet links to its NeutralWire page. Story counts show how many stories in this snapshot include the outlet."
      />

      <section data-country-compares aria-labelledby="country-compares-heading" className="mb-8">
        <h2 id="country-compares-heading" className="mb-1 text-lg font-bold">
          Top compare pairs for {hub.name}
        </h2>
        <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
          Pairs with at least one outlet linked to {hub.name}, ranked by shared
          stories in the comparison snapshot.
        </p>
        {hub.topComparePairs.length === 0 ? (
          <p className="rounded-xl border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
            No compare pairs for {hub.name} in this snapshot yet.{' '}
            <Link href="/compare" className="underline">
              All comparisons
            </Link>
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border text-sm">
            {hub.topComparePairs.map((pair) => (
              <li key={pair.key} data-country-compare={pair.key} className="px-4 py-3">
                <Link href={`/compare/${pair.key}`} className="font-semibold hover:underline">
                  {pair.a.name} vs {pair.b.name} coverage
                </Link>
                <p className="mt-1 text-xs text-muted-foreground">
                  {pair.sharedCount} shared {pair.sharedCount === 1 ? 'story' : 'stories'}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <HubStoryList
        stories={hub.widestStories}
        kind="widest"
        heading="Widest-spread recent stories"
        note="Stories with the widest left, centre and right spread, newest first as the tie-breaker."
        emptyText={`No stories for ${hub.name} in this snapshot yet.`}
      />

      <HubStoryList
        stories={hub.latestStories}
        kind="latest"
        heading={`Latest ${hub.name} stories`}
        note="The newest 10 stories covered by outlets linked to this country."
        emptyText={`No stories for ${hub.name} in this snapshot yet.`}
      />

      <section
        data-country-feed
        className="mb-8 rounded-xl border border-border bg-card/40 p-4 text-sm"
      >
        <h2 className="mb-1 text-base font-bold">Country RSS feed</h2>
        <p className="mb-2 text-xs leading-relaxed text-muted-foreground">
          Follow the newest 30 stories from {hub.name} outlets in any feed reader.
        </p>
        <a
          href={hub.feedPath}
          data-country-feed-link={hub.feedPath}
          className="break-all font-medium underline"
        >
          {SITE_URL}
          {hub.feedPath}
        </a>
      </section>

      <div className="flex flex-wrap gap-3 text-sm">
        <Link
          href="/countries"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          All countries
        </Link>
        <Link
          href="/topics"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          All topics
        </Link>
        <Link
          href="/feeds"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          All RSS feeds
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

export default async function CountryHubPage({ params }: CountryProps) {
  const { slug } = await params
  const hub = readCountryHub(slug)
  if (!hub) notFound()
  return <CountryHubView hub={hub} />
}
