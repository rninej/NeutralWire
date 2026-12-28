import type { Metadata } from 'next'
import { readStaticFlags } from '@/lib/static-data'
import { VideoWatchProvider, VideoPreviewProvider } from '@/lib/video-watch'
import PageClient from '../page-client'

/**
 * Static-host replacement for /share (the dynamic query/cookie page on
 * Vercel). GitHub Pages serves this pre-rendered shell for /share and
 * /share?topic=…, and PageClient reads the query string in the browser.
 */
export const dynamic = 'force-static'
export const revalidate = false

const SITE_URL = 'https://neutralwire.org'

export const metadata: Metadata = {
  title: 'NeutralWire — See How Every Outlet Spins the Same Story',
  description:
    'Is your news feeding you the full picture? NeutralWire compares how left, right, and center outlets cover the SAME story — side by side. See the bias, spot the spin, decide for yourself. Free, no paywalls, auto-detects your country.',
  openGraph: {
    title: 'NeutralWire — See How Every Outlet Spins the Same Story',
    description:
      'Is your news feeding you the full picture? Compare how left, right, and center outlets cover the SAME story — side by side. See the bias, spot the spin, decide for yourself.',
    type: 'website',
    url: SITE_URL + '/',
    images: [{ url: '/og-image.png', width: 1200, height: 630 }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'NeutralWire — See How Every Outlet Spins the Same Story',
    description:
      'Is your news feeding you the full picture? Compare how left, right, and center outlets cover the SAME story — side by side.',
    images: ['/og-image.png'],
  },
}

export default async function Page() {
  const flags = readStaticFlags()
  return (
    <VideoWatchProvider enabled={flags.videoWatch}>
      <VideoPreviewProvider enabled={flags.videoPreview}>
        <PageClient
          initialSubtopicNav={flags.initialSubtopicNav}
          popupSystem={flags.popupSystem}
          meshRelay={flags.meshRelay}
          userCron={flags.userCron}
          notifRaiseFix={flags.notifRaiseFix}
          smartPersonalization={flags.smartPersonalization}
        />
      </VideoPreviewProvider>
    </VideoWatchProvider>
  )
}
