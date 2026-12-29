import type { Metadata } from 'next'
import Link from '@/components/no-prefetch-link'
import { ArrowLeft, ShieldCheck } from 'lucide-react'
import { StatsCounter } from '@/components/stats-counter'
import { goatCounterCode } from '@/lib/goatcounter'

// Static page. The visit numbers are read in the browser from GoatCounter,
// so no server route is needed on GitHub Pages.
export const dynamic = 'force-static'

export const metadata: Metadata = {
  title: 'Visit Count — NeutralWire',
  description:
    'How many visits NeutralWire gets this month, in the last 7 days and today. A cookie-free, privacy-friendly counter with no personal data.',
  alternates: { canonical: '/stats' },
}

export default function StatsPage() {
  const code = goatCounterCode()

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="min-h-screen bg-background text-foreground outline-none"
    >
      <div className="mx-auto max-w-2xl px-4 pb-20 pt-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to NeutralWire
        </Link>

        <h1 className="mt-6 text-3xl font-extrabold tracking-tight">Visits</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Page views counted without cookies and without personal data.
        </p>

        {code ? (
          <StatsCounter code={code} />
        ) : (
          <div className="mt-6 rounded-xl border bg-muted/30 p-5 text-sm leading-relaxed text-muted-foreground">
            The public visit counter is not connected yet, so no visit numbers
            are shown here. The site owner only needs to set the GoatCounter
            site code to switch it on.
          </div>
        )}

        <div className="mt-6 rounded-xl border bg-muted/30 p-4">
          <div className="flex items-center gap-2 text-sm font-bold">
            <ShieldCheck className="h-4 w-4" />
            How we count
          </div>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            NeutralWire uses GoatCounter, a cookieless analytics service, to
            count page views on the public site. Each visit sends the page path
            and the referring site. GoatCounter sets no cookies, stores no IP
            address and keeps no personal data. The numbers are page views, not
            unique people, and they do not include visitors who block the
            script. No account is needed to read this page. Read more in the{' '}
            <Link
              href="/privacy"
              className="font-semibold underline underline-offset-2"
            >
              Privacy Policy
            </Link>
            .
          </p>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            This page counts visits only. For the rule behind every left,
            centre and right split on NeutralWire, read{' '}
            <Link
              href="/method"
              className="font-semibold underline underline-offset-2"
            >
              How we count
            </Link>
            .
          </p>
        </div>

        <p className="mt-6 text-xs text-muted-foreground">
          NeutralWire is free, has no ads and sells no data.
        </p>
      </div>
    </main>
  )
}
