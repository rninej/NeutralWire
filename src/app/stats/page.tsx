import type { Metadata } from 'next'
import Link from 'next/link'
import {
  ArrowLeft,
  Users,
  CalendarDays,
  ShieldCheck,
  History,
} from 'lucide-react'
import { getMonthlyHistory, getStats } from '@/lib/stats'

// Static page refreshed by ISR every 24 hours (Dec 26 CPU fix). The Firebase
// reads use a cacheable fetch (revalidate 86400) so regeneration never marks
// the page dynamic — a normal visit is served from the CDN without running code.
export const dynamic = 'force-static'
export const revalidate = false

export const metadata: Metadata = {
  title: 'Monthly Users — NeutralWire',
  description:
    'How many unique people used NeutralWire this month. A cookie-free, privacy-friendly counter.',
  alternates: { canonical: '/stats' },
}

function fmt(n: number): string {
  return n.toLocaleString('en-US')
}

function fmtUpdated(isoDate: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'UTC',
    }).format(new Date(isoDate))
  } catch {
    return isoDate
  }
}

export default async function StatsPage() {
  const [stats, history] = await Promise.all([
    getStats(undefined, { revalidate: 86400 }),
    getMonthlyHistory(6, undefined, { revalidate: 86400 }),
  ])
  const pastMonths = history.filter((m) => !m.current)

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

        <h1 className="mt-6 text-3xl font-extrabold tracking-tight">
          Monthly Users
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Unique visitors, counted without cookies.
        </p>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border bg-muted/30 p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <CalendarDays className="h-4 w-4" />
              {stats.monthLabel}
            </div>
            <div className="mt-2 text-4xl font-extrabold tracking-tight">
              {fmt(stats.monthlyVisitors)}
            </div>
            <div className="mt-1 text-sm text-muted-foreground">
              unique visitors this month
            </div>
          </div>
          <div className="rounded-xl border bg-muted/30 p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <Users className="h-4 w-4" />
              All time
            </div>
            <div className="mt-2 text-4xl font-extrabold tracking-tight">
              {fmt(stats.totalVisitors)}
            </div>
            <div className="mt-1 text-sm text-muted-foreground">
              unique visitors since the counter started
            </div>
          </div>
        </div>

        <p className="mt-3 text-xs text-muted-foreground">
          Last updated:{' '}
          <time dateTime={stats.updatedAt}>{fmtUpdated(stats.updatedAt)} UTC</time>
        </p>

        {pastMonths.length > 0 && (
          <section className="mt-6 rounded-xl border bg-muted/30 p-4">
            <h2 className="flex items-center gap-2 text-sm font-bold">
              <History className="h-4 w-4" />
              Past months
            </h2>
            <ul className="mt-3 divide-y">
              {pastMonths.map((m) => (
                <li
                  key={m.month}
                  className="flex items-center justify-between py-2 text-sm"
                >
                  <span className="text-muted-foreground">{m.label}</span>
                  <span className="font-semibold tabular-nums">
                    {fmt(m.visitors)}{' '}
                    <span className="font-normal text-muted-foreground">
                      {m.visitors === 1 ? 'visitor' : 'visitors'}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="mt-6 rounded-xl border bg-muted/30 p-4">
          <div className="flex items-center gap-2 text-sm font-bold">
            <ShieldCheck className="h-4 w-4" />
            How we count
          </div>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Each visit is turned into a one-way salted hash of your IP address,
            browser user agent and the current month. We store only the hash,
            never the IP address. The hash is used to count each person once
            per month. Crawlers that identify themselves are not counted. Some
            automated traffic still gets through, so treat this as a rough
            count, not as full analytics. No cookies and no account are
            needed. Read more in the{' '}
            <Link
              href="/privacy"
              className="font-semibold underline underline-offset-2"
            >
              Privacy Policy
            </Link>
            .
          </p>
        </div>

        <p className="mt-6 text-xs text-muted-foreground">
          Data from the first-party counter at{' '}
          <code className="rounded bg-muted/60 px-1">/api/stats</code>. NeutralWire
          is free, has no ads and sells no data.
        </p>
      </div>
    </main>
  )
}
