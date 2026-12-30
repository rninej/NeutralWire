import type { Metadata } from 'next'
import Link from '@/components/no-prefetch-link'
import { readStaticFlags } from '@/lib/static-data'
import { VideoWatchProvider, VideoPreviewProvider } from '@/lib/video-watch'
import { StarOnGitHub } from '@/components/star-on-github'
import { LatestStoryLinks } from '@/components/latest-story-links'
import { CompareStrip } from '@/components/compare-strip'
import { readCompareData } from '@/lib/compare-data'
import { FeedErrorBoundary } from '@/components/feed-error-boundary'
import { FeedFailureNotice } from '@/components/feed-failure-notice'
import PageClient from './page-client'

/**
 * / — the static/ISR home shell (Dec 26, 2026 CPU fix).
 *
 * The page shell has no cookies() and no searchParams, so a normal visit is
 * served from the Vercel CDN cache without running a server function. The
 * feed itself is still fetched client-side from /api/news, exactly as before.
 *
 * Requests that need a per-request render (search params such as ?topic= for
 * OG previews, ?ref= referral attribution, ?category= deep links, or the
 * personal nw_nav header-design cookie) are rewritten by middleware to the
 * internal /share page, which keeps the visitor's URL as '/'.
 *
 * The flags come from the shared src/lib/home-flags.ts module (same module and
 * memos as the /home alias), so flag flips from /debug appear within one
 * revalidate window (1 hour).
 */
export const dynamic = 'force-static'
export const revalidate = false

const SITE_URL = 'https://neutralwire.org'

export const metadata: Metadata = {
  title: 'NeutralWire — See How Every Outlet Spins the Same Story',
  description:
    'Is your news feeding you the full picture? NeutralWire compares how left, right, and center outlets cover the SAME story — side by side. See the bias, spot the spin, decide for yourself. Free, no paywalls, auto-detects your country.',
  alternates: {
    canonical: SITE_URL + '/',
  },
  openGraph: {
    title: 'NeutralWire — See How Every Outlet Spins the Same Story',
    description: 'Is your news feeding you the full picture? Compare how left, right, and center outlets cover the SAME story — side by side. See the bias, spot the spin, decide for yourself.',
    type: 'website',
    url: SITE_URL + '/',
    images: [{ url: '/og-image.png', width: 1200, height: 630 }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'NeutralWire — See How Every Outlet Spins the Same Story',
    description: 'Is your news feeding you the full picture? Compare how left, right, and center outlets cover the SAME story — side by side.',
    images: ['/og-image.png'],
  },
}

export default async function HomePage() {
  // Cacheable Firebase reads (revalidate 3600) keep this route static/ISR.
  const flags = readStaticFlags()

  return (
    <VideoWatchProvider enabled={flags.videoWatch}>
      <VideoPreviewProvider enabled={flags.videoPreview}>
        <FeedErrorBoundary>
          <PageClient
            initialSubtopicNav={flags.initialSubtopicNav}
            popupSystem={flags.popupSystem}
            meshRelay={flags.meshRelay}
            userCron={flags.userCron}
            notifRaiseFix={flags.notifRaiseFix}
            smartPersonalization={flags.smartPersonalization}
          />
        </FeedErrorBoundary>
        <FeedFailureNotice />
        <LatestStoryLinks />
        <CompareStrip pairs={readCompareData().pairs} />
        <p
          data-home-reports-link
          className="mx-auto max-w-[1440px] px-4 pb-8 text-xs font-semibold lg:px-6"
        >
          <Link href="/reports" className="underline">
            Daily coverage reports: how outlets split the news each day
          </Link>
        </p>
        {/* Quiet second row of the site footer: open data and GitHub star. */}
        <footer className="-mt-2 bg-muted/30 pb-4">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-center gap-3 px-4 text-center text-xs text-muted-foreground lg:px-6">
            <Link href="/data" className="hover:underline">
              Open data
            </Link>
            <Link href="/feeds" className="hover:underline">
              Feeds
            </Link>
            <Link href="/outlets" className="hover:underline">
              Outlets
            </Link>
            <Link href="/countries" className="hover:underline">
              Countries
            </Link>
            <Link href="/topics" className="hover:underline">
              Topics
            </Link>
            <Link href="/reports" className="hover:underline">
              Daily reports
            </Link>
            <Link href="/week" className="hover:underline">
              Weekly reports
            </Link>
            <Link href="/date" className="hover:underline">
              Date archive
            </Link>
            <Link href="/compare" className="hover:underline">
              Compare
            </Link>
            <Link href="/media-bias-chart" className="hover:underline">
              Media bias chart
            </Link>
            <Link href="/method" className="hover:underline">
              How we count
            </Link>
            <Link href="/cite" className="hover:underline">
              How to cite
            </Link>
            <Link href="/embed/docs" className="hover:underline">
              Embed widget
            </Link>
            <Link
              href="/free-ground-news-alternative"
              className="hover:underline"
            >
              Free Ground News alternative
            </Link>
            <StarOnGitHub />
          </div>
        </footer>
      </VideoPreviewProvider>
    </VideoWatchProvider>
  )
}
