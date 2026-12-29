'use client'

/**
 * stats-counter.tsx — reads public page-view totals from GoatCounter.
 *
 * The site is a static export, so the numbers are fetched in the browser
 * from GoatCounter's token-free public counter URL. The page shows only
 * real numbers: while loading it says so, and on failure it shows a clear
 * message instead of a fake or empty box.
 */

import { useEffect, useState } from 'react'
import { CalendarDays,CalendarRange,Clock,Users } from 'lucide-react'
import {
  goatCounterCountUrl,
  parseGoatCounterCount,
  utcDay,
  utcDaysAgoStart,
  utcMonthStart,
} from '@/lib/goatcounter'

interface Counts {
  month: number
  today: number
  week: number
  total: number
  fetchedAt: string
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

async function fetchCount(url: string): Promise<number> {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw new Error(`counter ${res.status}`)
  const count = parseGoatCounterCount(await res.json())
  if (count === null) throw new Error('bad counter response')
  return count
}

export function StatsCounter({ code }: { code: string }) {
  const [counts, setCounts] = useState<Counts | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    const now = new Date()
    const today = utcDay(now)
    const monthStart = utcMonthStart(now)
    const weekStart = utcDaysAgoStart(now, 7)
    Promise.all([
      fetchCount(goatCounterCountUrl(code, { start: monthStart, end: today })),
      fetchCount(goatCounterCountUrl(code, { start: today, end: today })),
      fetchCount(goatCounterCountUrl(code, { start: weekStart, end: today })),
      fetchCount(goatCounterCountUrl(code)),
    ])
      .then(([month, todayCount, week, total]) => {
        if (cancelled) return
        setCounts({
          month,
          today: todayCount,
          week,
          total,
          fetchedAt: new Date().toISOString(),
        })
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [code])

  if (failed) {
    return (
      <div className="mt-6 rounded-xl border bg-muted/30 p-5 text-sm text-muted-foreground">
        The public visit counter is not available right now. Please try again
        later. No visit numbers are shown until the counter answers.
      </div>
    )
  }

  if (!counts) {
    return (
      <div
        className="mt-6 rounded-xl border bg-muted/30 p-5 text-sm text-muted-foreground"
        aria-live="polite"
        aria-busy="true"
      >
        Loading the visit count…
      </div>
    )
  }

  return (
    <>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border bg-muted/30 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
            <CalendarDays className="h-4 w-4" />
            This month
          </div>
          <div className="mt-2 text-4xl font-extrabold tracking-tight">
            {fmt(counts.month)}
          </div>
          <div className="mt-1 text-sm text-muted-foreground">
            visits this month
          </div>
        </div>
        <div className="rounded-xl border bg-muted/30 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
            <Clock className="h-4 w-4" />
            Today
          </div>
          <div className="mt-2 text-4xl font-extrabold tracking-tight">
            {fmt(counts.today)}
          </div>
          <div className="mt-1 text-sm text-muted-foreground">
            visits today (UTC)
          </div>
        </div>
        <div className="rounded-xl border bg-muted/30 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
            <CalendarRange className="h-4 w-4" />
            Last 7 days
          </div>
          <div className="mt-2 text-4xl font-extrabold tracking-tight">
            {fmt(counts.week)}
          </div>
          <div className="mt-1 text-sm text-muted-foreground">
            visits in the last 7 days (UTC)
          </div>
        </div>
        <div className="rounded-xl border bg-muted/30 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
            <Users className="h-4 w-4" />
            All time
          </div>
          <div className="mt-2 text-4xl font-extrabold tracking-tight">
            {fmt(counts.total)}
          </div>
          <div className="mt-1 text-sm text-muted-foreground">
            visits since the counter started
          </div>
        </div>
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        Last updated:{' '}
        <time dateTime={counts.fetchedAt}>{fmtUpdated(counts.fetchedAt)} UTC</time>
      </p>
    </>
  )
}
