import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { readHubCatalog, readTopicHub, type TopicHub } from '@/lib/hubs-data'
import { HubStoryList, LeanSplit, OutletsByLean } from '@/components/hub-sections'
import { SITE_NAME } from '@/lib/site'

export const dynamic = 'force-static'
export const dynamicParams = false
export const revalidate = false

const SITE_URL = 'https://neutralwire.org'

interface TopicProps {
  params: Promise<{ slug: string }>
}

export function generateStaticParams() {
  return readHubCatalog().topics.map((hub) => ({ slug: hub.slug }))
}

export function buildTopicHubMetadata(hub: TopicHub): {
  title: string
  description: string
  canonical: string
} {
  const left = hub.leanSplit.percents.left
  const center = hub.leanSplit.percents.center
  const right = hub.leanSplit.percents.right
  return {
    title:
      `${hub.label} news coverage: ${hub.storyCount} stories, ` +
      `${hub.outletCount} outlets, ${left}% left — ${SITE_NAME}`,
    description:
      `${hub.storyCount} ${hub.label.toLowerCase()} stories covered by ` +
      `${hub.outletCount} outlets. Coverage split: ${left}% left, ${center}% centre ` +
      `and ${right}% right. See the outlets covering it most, widest-spread stories and latest coverage.`,
    canonical: hub.pagePath,
  }
}

export async function generateMetadata({ params }: TopicProps): Promise<Metadata> {
  const { slug } = await params
  const hub = readTopicHub(slug)
  if (!hub) return {}
  const fields = buildTopicHubMetadata(hub)
  return {
    title: fields.title,
    description: fields.description,
    alternates: { canonical: fields.canonical },
    openGraph: {
      title: `${hub.label} news coverage`,
      description: fields.description,
      type: 'website',
      url: fields.canonical,
      siteName: SITE_NAME,
    },
  }
}

export function TopicHubView({ hub }: { hub: TopicHub }) {
  const left = hub.leanSplit.percents.left
  const center = hub.leanSplit.percents.center
  const right = hub.leanSplit.percents.right
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: `${hub.label} news coverage`,
    description: `${hub.storyCount} ${hub.label.toLowerCase()} stories covered by ${hub.outletCount} outlets.`,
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
      data-topic-hub={hub.slug}
      data-outlet-count={hub.outletCount}
      data-story-count={hub.storyCount}
      data-lean-left-percent={left}
      data-lean-center-percent={center}
      data-lean-right-percent={right}
      className="mx-auto min-h-screen max-w-4xl px-4 py-10 lg:px-6"
    >
      <Link
        href="/topics"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        ← All topics
      </Link>

      <h1 className="mb-3 text-2xl font-bold tracking-tight md:text-3xl">
        {hub.label} news coverage
      </h1>
      <p className="mb-6 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        {hub.storyCount} {hub.storyCount === 1 ? 'story' : 'stories'} in{' '}
        {hub.label.toLowerCase()} covered by {hub.outletCount}{' '}
        {hub.outletCount === 1 ? 'outlet' : 'outlets'}. The coverage split is{' '}
        {left}% left, {center}% centre and {right}% right. Counts come from the
        current NeutralWire snapshot.
      </p>

      <div className="mb-8 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card/60 p-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Outlets
          </div>
          <div className="mt-1 text-2xl font-bold" data-topic-outlet-count>
            {hub.outletCount}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card/60 p-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Stories
          </div>
          <div className="mt-1 text-2xl font-bold" data-topic-story-count>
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
        heading={`Outlets covering ${hub.label.toLowerCase()} most`}
        note="Outlets are grouped by lean and sorted by how many stories in this topic they covered. Each outlet links to its NeutralWire page."
      />

      <HubStoryList
        stories={hub.widestStories}
        kind="widest"
        heading="Widest-spread recent stories"
        note="Stories in this topic with the widest left, centre and right spread, newest first as the tie-breaker."
        emptyText={`No ${hub.label.toLowerCase()} stories are in this snapshot yet.`}
      />

      <HubStoryList
        stories={hub.latestStories}
        kind="latest"
        heading={`Latest ${hub.label.toLowerCase()} stories`}
        note="The newest 10 stories in this topic."
        emptyText={`No ${hub.label.toLowerCase()} stories are in this snapshot yet.`}
      />

      <div className="flex flex-wrap gap-3 text-sm">
        <Link
          href="/topics"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          All topics
        </Link>
        <Link
          href="/countries"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          All countries
        </Link>
        <Link
          href="/feeds"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          RSS feeds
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

export default async function TopicHubPage({ params }: TopicProps) {
  const { slug } = await params
  const hub = readTopicHub(slug)
  if (!hub) notFound()
  return <TopicHubView hub={hub} />
}
