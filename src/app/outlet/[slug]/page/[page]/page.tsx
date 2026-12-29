import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { OutletPageView, readOutletsAndStories } from '@/app/outlet/[slug]/page'
import {
  buildOutletGroupedStoriesFromList,
  buildOutletPageData,
  normalizeOutlets,
  outletPageHref,
} from '@/lib/outlet-pages'
import { buildOutletSlugs } from '@/lib/outlet-slugs'
import { readCompareData } from '@/lib/compare-data'
import { readReportsData } from '@/lib/reports-data'
import { utcDateKey } from '@/lib/reports-core.mjs'
import { SITE_NAME } from '@/lib/site'

export const dynamic = 'force-static'
export const dynamicParams = false
export const revalidate = false

interface OutletPageProps {
  params: Promise<{ slug: string; page: string }>
}

export function generateStaticParams() {
  const { outlets, stories } = readOutletsAndStories()
  const normalized = normalizeOutlets(outlets)
  const slugs = buildOutletSlugs(normalized)
  const params: { slug: string; page: string }[] = []
  for (const outlet of normalized) {
    const slug = slugs.get(outlet.id)
    if (!slug) continue
    const data = buildOutletPageData(outlets, stories, slug)
    if (!data) continue
    const grouped = buildOutletGroupedStoriesFromList(data.allStories)
    for (let page = 2; page <= grouped.totalPages; page++) {
      params.push({ slug, page: String(page) })
    }
  }
  return params
}

export async function generateMetadata({ params }: OutletPageProps): Promise<Metadata> {
  const { slug, page } = await params
  const { outlets, stories } = readOutletsAndStories()
  const data = buildOutletPageData(outlets, stories, slug)
  if (!data) return {}
  const pageNumber = Number(page)
  const canonical = outletPageHref(slug, pageNumber)
  const count = data.storyCount ?? 0
  const title = `${data.name} stories — page ${pageNumber} — ${SITE_NAME}`
  const description = `Page ${pageNumber} of all ${count} ${count === 1 ? 'story' : 'stories'} for ${data.name} in NeutralWire data, newest first and grouped by day.`
  return {
    title,
    description,
    alternates: {
      canonical,
      types: { 'application/rss+xml': `/feed/outlet/${slug}.xml` },
    },
    openGraph: {
      title: `${data.name} stories — page ${pageNumber}`,
      description,
      type: 'article',
      url: canonical,
      siteName: SITE_NAME,
    },
  }
}

export default async function OutletNumberedPage({ params }: OutletPageProps) {
  const { slug, page } = await params
  const { outlets, stories } = readOutletsAndStories()
  const data = buildOutletPageData(outlets, stories, slug)
  if (!data) notFound()
  const pageNumber = Number(page)
  const grouped = buildOutletGroupedStoriesFromList(data.allStories, pageNumber)
  if (
    !Number.isInteger(pageNumber) ||
    pageNumber < 2 ||
    pageNumber > grouped.totalPages
  ) {
    notFound()
  }
  const comparePairs = readCompareData().pairsByOutletId.get(data.id) ?? []
  let reportDate: string | null = null
  if (data.evidence.latestSeen) {
    const key = utcDateKey(data.evidence.latestSeen)
    if (readReportsData().days.some((day) => day.date === key)) reportDate = key
  }
  return (
    <OutletPageView
      data={data}
      comparePairs={comparePairs}
      reportDate={reportDate}
      page={pageNumber}
    />
  )
}
