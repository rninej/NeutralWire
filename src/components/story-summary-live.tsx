'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import { TrendingUp } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { SummarySkeleton } from '@/components/summary-skeleton'
import {
  parseSummarySections,
  isTemplateSummary,
} from '@/lib/summary-sections'

/**
 * StorySummaryLive — the app's "Neutral Summary" card, on the crawlable
 * /story/<id> page Google links to.
 *
 * WHY THIS EXISTS: the story page used to render whatever thin wire
 * snippet lived on the topic node (topic.summary) — users clicking a
 * Google result landed on a shell with no neutral summary at all. The
 * REAL neutral summary lives in Firebase at summaries/<topicId>
 * (generated once, on demand, by /api/summary when a visitor opens the
 * story in the app).
 *
 * Behaviour:
 *  - Server-rendered with the STORED summary when one exists (full
 *    neutral summary right in the HTML — what Googlebot indexes).
 *  - When none exists yet: renders the best fallback text immediately,
 *    then POSTs /api/summary on mount — the SAME route the app uses —
 *    and swaps in the generated summary when it arrives (persisted by
 *    the route when it is a real LLM summary, so the NEXT server render
 *    has it in the raw HTML). During a total AI-provider outage the
 *    POST returns the extractive summary built from the story's real
 *    articles — also swapped in, so the card is never left empty.
 *    Only a genuinely empty/template response keeps the fallback (or
 *    hides the card when there was no fallback at all — same policy
 *    as the in-app topic detail).
 */

interface StorySummaryLiveProps {
  topicId: string
  title: string
  /** Up to 12 articles — context for the summary POST. */
  articles: Array<{
    title: string
    description: string
    sourceName: string
    leaning: string
  }>
  /** Stored LLM summary, or the topic's wire-snippet fallback. */
  initialSummary: string
  /** True when initialSummary is a STORED LLM summary (no fetch needed). */
  hasStoredSummary: boolean
  /** Static mode: never call /api/summary on mount (story pages). */
  autoGenerate?: boolean
}

type Status = 'static' | 'generating' | 'upgraded' | 'failed'

export function StorySummaryLive({
  topicId,
  title,
  articles,
  initialSummary,
  hasStoredSummary,
  autoGenerate = true,
}: StorySummaryLiveProps) {
  const [summary, setSummary] = React.useState(initialSummary)
  const [status, setStatus] = React.useState<Status>(
    hasStoredSummary || !autoGenerate ? 'static' : 'generating',
  )

  React.useEffect(() => {
    if (hasStoredSummary || !autoGenerate) return
    let cancelled = false
    let upgradeTimer: ReturnType<typeof setTimeout> | null = null
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 25_000)

    // ── BACKGROUND UPGRADE (Nov 2026) ── one delayed retry when the first
    // POST could only return the extractive fallback (all providers were
    // rate-limited). The server's interactive backoff (60s) has lapsed by
    // the time it fires, so it re-runs the LLM and silently swaps in the
    // REAL summary while the visitor reads. Single shot, no loop.
    const scheduleFallbackUpgrade = () => {
      upgradeTimer = setTimeout(async () => {
        if (cancelled) return
        try {
          const res = await fetch('/api/summary', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ topicId, title, articles, topicSummary: initialSummary }),
          })
          if (!res.ok) return
          const data = (await res.json()) as { summary?: string; fallback?: boolean }
          if (!cancelled && data.summary && data.fallback !== true && !isTemplateSummary(data.summary)) {
            setSummary(data.summary)
          }
        } catch {
          // best-effort upgrade — silent
        }
      }, 65_000)
    }

    fetch('/api/summary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topicId,
        title,
        articles,
        topicSummary: initialSummary,
      }),
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = (await res.json()) as {
          summary?: string
          fallback?: boolean
        }
        if (cancelled) return
        // Empty or TEMPLATE junk (the banned filler) is never shown.
        // `fallback: true` — the extractive summary built from the
        // story's REAL articles — IS swapped in: it is genuine content
        // and richer than the wire snippet, and it is what keeps the
        // summary card populated during a total AI-provider outage.
        // It is never persisted server-side, so the next visitor's
        // POST still retries the LLM and upgrades to the real summary.
        if (!data.summary || isTemplateSummary(data.summary)) {
          setStatus('failed')
          return
        }
        setSummary(data.summary)
        setStatus('upgraded')
        if (data.fallback === true) scheduleFallbackUpgrade()
      })
      .catch(() => {
        if (!cancelled) setStatus('failed')
      })
      .finally(() => clearTimeout(timer))

    return () => {
      cancelled = true
      controller.abort()
      clearTimeout(timer)
      if (upgradeTimer) clearTimeout(upgradeTimer)
    }
    // Deps stay minimal ON PURPOSE (session57b): title/articles/
    // initialSummary are captured at mount — the story page is a server
    // component, its props never change identity, and widening this
    // array would re-fire the POST on every parent re-render (the
    // "tries to generate and never gives a summary" churn bug).
  }, [topicId, hasStoredSummary])

  // Parse sections (memoised) — MUST run before any early return below
  // so hook order is stable across renders.
  const sections = React.useMemo(
    () => parseSummarySections(summary),
    [summary],
  )

  // No fallback AND generation failed → hide the card entirely (the
  // in-app topic detail applies the same policy).
  if (!summary && status === 'failed') return null

  return (
    <Card className="mt-6 gap-0 p-5 md:p-6">
      <div className="mb-3 flex items-center gap-2">
        <TrendingUp className="h-5 w-5 text-muted-foreground" />
        <h2 className="text-base font-bold">Neutral Summary</h2>
        {status === 'generating' && (
          <span className="ml-auto flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-60" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-primary" />
            </span>
            Writing the full neutral summary…
          </span>
        )}
      </div>

      {sections.length === 0 ? (
        // No text at all yet — the polished shared skeleton (mirrors the
        // real summary's heading+paragraph rhythm, desktop-tuned) while
        // the first summary generates.
        <SummarySkeleton />
      ) : status === 'upgraded' ? (
        <motion.div
          key="upgraded"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className="space-y-4 text-base leading-relaxed text-foreground/90 md:text-[17px] md:leading-[1.7]"
        >
          {sections.map((s, i) => renderSection(s, i))}
        </motion.div>
      ) : (
        <div className="space-y-4 text-base leading-relaxed text-foreground/90 md:text-[17px] md:leading-[1.7]">
          {sections.map((s, i) => renderSection(s, i))}
        </div>
      )}
    </Card>
  )
}

function renderSection(
  s: { kind: 'heading' | 'paragraph'; heading?: string; segments: Array<{ text: string; bold: boolean }> },
  i: number,
) {
  if (s.kind === 'heading') {
    return (
      <h3
        key={i}
        className={`text-lg font-bold text-foreground mb-1 ${i > 0 ? 'mt-5' : ''}`}
      >
        {s.heading}
      </h3>
    )
  }
  return (
    <p key={i}>
      {s.segments.map((seg, j) =>
        seg.bold ? (
          <strong key={j} className="font-bold text-foreground">
            {seg.text}
          </strong>
        ) : (
          <span key={j}>{seg.text}</span>
        ),
      )}
    </p>
  )
}
