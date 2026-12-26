'use client'

import * as React from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useDragControls, type PanInfo } from 'framer-motion'
import {
  X,
  Clock,
  ExternalLink,
  Globe,
  Share2,
  Check,
  Loader2,
  AlertCircle,
  TrendingUp,
  MessageCircle,
  Send,
  ThumbsUp,
  ThumbsDown,
  Download,
  FileText,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PremiumDiamond } from '@/components/premium-ui'
import { isTemplateSummary } from '@/lib/summary-sections'
import { dedupeArticles } from '@/lib/topic-dedupe'
import { SummarySkeleton } from '@/components/summary-skeleton'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { BiasBar } from '@/components/bias-bar'
import { cn, safeImageUrl } from '@/lib/utils'
import type { TopicArticle } from '@/lib/news-aggregator'
import { getDeviceId } from '@/lib/referral'
import { bumpEngagementForTopic } from '@/lib/user-interests'
import { getRating } from '@/lib/source-ratings'
import { useVideoWatch } from '@/lib/video-watch'
import { InlineVideo, WatchPill } from '@/components/video-player'
import {
  cancelLateVideoArm,
  consumeVideoAutoplay,
  onLateVideoArm,
  pauseAllPreviews,
  resumeAllPreviews,
  type ResolvedVideo,
} from '@/lib/video-preview-store'

interface TopicDetailProps {
  topic: TopicArticle
  onClose: () => void
  /** TRUE when opened via the notification's Like button (the /?topic=x&like=1
   *  URL or the SW's open-topic message): the article auto-presses its own
   *  like button shortly after opening — the user SEES the thumbs-up pop
   *  green, and the personal ranking boost lands exactly as if they had
   *  tapped it themselves. One-shot (a later manual open never re-likes). */
  autoLike?: boolean
  /** Called when the topic is broken (no sources + no summary after all
   *  fetches fail). The parent should remove it from the feed so it
   *  doesn't bother other users. */
  onReportBroken?: (topicId: string) => void
}

const LEANING_BADGE: Record<string, { label: string; cls: string }> = {
  left: { label: 'Left', cls: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300' },
  center: { label: 'Center', cls: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300' },
  right: { label: 'Right', cls: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' },
}

/**
 * Format a timestamp as a fixed date/time string.
 * Shows 'Mon 24 Jul, 14:30' — doesn't change between renders.
 */
function formatTime(ms: number): string {
  const d = new Date(ms)
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const day = days[d.getDay()]
  const date = d.getDate()
  const month = months[d.getMonth()]
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${day} ${date} ${month}, ${hh}:${mm}`
}

export function TopicDetail({ topic, onClose, onReportBroken, autoLike = false }: TopicDetailProps) {
  const [summary, setSummary] = React.useState<string | null>(null)
  const [summaryLoading, setSummaryLoading] = React.useState(true)
  const [summaryError, setSummaryError] = React.useState<string | null>(null)
  const [shared, setShared] = React.useState(false)
  const [imgError, setImgError] = React.useState(false)
  const [imgUseProxy, setImgUseProxy] = React.useState(false)
  const [askAiOpen, setAskAiOpen] = React.useState(false)
  // Like/dislike state: null = no vote, 'liked' = thumbs up, 'disliked' = thumbs down
  const [likeState, setLikeState] = React.useState<'liked' | 'disliked' | null>(null)
  // Brief banner shown when the like button was auto-pressed for the user
  // (notification Like tap) — confirms the action landed.
  const [autoLikedToast, setAutoLikedToast] = React.useState(false)
  // ── Experimental Watch button (video feature) ──
  // The video plays INLINE inside the hero news image (no popup): tapping
  // the Watch square swaps the photo for the embedded player; the player's
  // own close square swaps it back.
  const videoWatchOn = useVideoWatch()
  // Opened from a playing home-feed preview (user: "when I click on the
  // preview it should open the article with the video playing, not the
  // normal image with the play button") — the resolved video was handed
  // over from the card, so the player starts rolling immediately: no
  // fetch, no loading state, no photo+Watch-square interlude. Consumed
  // during the FIRST render through a lazy ref (an effect would leave a
  // one-frame photo + Watch-square flash before the video overlay mounts
  // — the user reads that as a glitchy transition). The ref pattern is
  // strict-mode-safe: double-invoked renders share it, so the one-shot
  // handoff is consumed exactly once.
  const handedOffRef = React.useRef<ResolvedVideo | null | undefined>(undefined)
  if (handedOffRef.current === undefined) {
    handedOffRef.current = consumeVideoAutoplay(topic.topicId)
  }
  const [handedOffVideo, setHandedOffVideo] = React.useState<ResolvedVideo | null>(
    handedOffRef.current,
  )
  const [videoOpen, setVideoOpen] = React.useState(false)
  // ── LATE handoff (user: "a few times when i click on a preview video
  // it takes me to the article and the video doesn't play in the
  // article") ──
  // The card was tapped while its video was still RESOLVING — the
  // fetch lands a beat after this sheet opened. The store notifies us
  // the moment that happens; we start playing it here exactly like the
  // synchronous handoff (unless the user already opened the video
  // themselves via the Watch square).
  React.useEffect(() => {
    if (!videoWatchOn) return
    const off = onLateVideoArm((armedTopicId, video) => {
      if (armedTopicId !== topic.topicId) return
      if (videoOpen || handedOffVideo) return
      setHandedOffVideo(video)
    })
    return () => {
      off()
      // The article closed before the video resolved — drop the
      // request so the feed preview just plays normally when it lands.
      cancelLateVideoArm(topic.topicId)
    }
  }, [topic.topicId, videoWatchOn, videoOpen, handedOffVideo])
  // ── Article-open silencing (see video-preview-store) ──
  // The sheet renders OVER the still-mounted feed — every rolling card
  // preview pauses while the article is open (otherwise a preview's
  // audio loops behind the sheet, doubling up with this article's own
  // player) and resumes where it left off when the sheet closes.
  React.useEffect(() => {
    pauseAllPreviews()
    return () => resumeAllPreviews()
     
  }, [])
  // Full topic fetched from /api/topic/[id] — used when the slim feed
  // response (slim=1) strips the articles array. This guarantees the
  // "All Sources" section always has articles to show.
  const [displayTopic, setDisplayTopic] = React.useState<TopicArticle | null>(null)
  // ── Sticky Ask AI button ──
  // The "Ask AI" button lives inside the Neutral Summary card. When the
  // user scrolls past it (it goes above the top bar), we show a compact
  // Ask AI button in the sticky top bar (between Close and Share) so
  // it's always accessible.
  //
  // We track the ORIGINAL Ask AI button's position (not the whole card)
  // so the sticky appears the moment the button scrolls off-screen —
  // not after the entire summary card has passed.
  const [askAiSticky, setAskAiSticky] = React.useState(false)
  const askAiButtonRef = React.useRef<HTMLButtonElement | null>(null)
  // ── Compact-bar mode (owner request, Sep 2026) ──
  // The sticky Ask AI used to collapse to icon-only and fold the Share
  // label away on EVERY phone. For NON-ultra visitors the bar has plenty
  // of room (no Export button renders — it is an Ultra-only surface), so
  // both buttons keep their FULL form (wordmarks + all) — "you can take
  // up the space, it's fine". Ultra (and the donation model, where
  // everything is unlocked) still compacts on phones: the Export button
  // joins the bar and a 360px row genuinely needs the elbow room.
  const compactBar = true
  // The story dialog element itself. MUST be a ref, NOT
  // document.querySelector('[role="dialog"]') — other overlays can carry
  // the dialog role too (the cookie-consent banner renders EARLIER in the
  // DOM and querySelector returns the first match), which silently bound
  // the scroll listener to an element that never scrolls → the sticky
  // Ask AI never appeared (user-reported on first-visit free accounts,
  // exactly when the cookie banner is mounted).
  const dialogRef = React.useRef<HTMLDivElement | null>(null)

  // ── Swipe-down-to-close (mobile sheet gesture) ──
  // The article opens as a full-screen sheet; the universal mobile
  // expectation is "drag down from the top to dismiss it". The gesture
  // STARTS ONLY on the sticky top bar (dragListener=false +
  // useDragControls started from the bar's pointerdown) so dragging can
  // never fight the article's own touch scrolling below the bar — you
  // scroll the content with your thumb anywhere, and close the sheet by
  // pulling the top bar (or the grabber handle) down. Releasing past the
  // distance/velocity threshold calls onClose; otherwise the sheet
  // rubber-bands back (dragConstraints + elastic bottom). The exit is a
  // slide to y:100% for every close path, so a drag-close glides out in
  // the SAME direction the user was pulling.
  const dragControls = useDragControls()
  const handleDragEnd = (_: unknown, info: PanInfo) => {
    // Pull distance past ~100px, or a decisive flick (>550px/s downward).
    if (info.offset.y > 100 || info.velocity.y > 550) {
      onClose()
    }
  }

  // ── Like/dislike persistence ──
  // Load saved vote from localStorage on mount (instant, no Firebase read needed).
  // Also save to Firebase so it syncs across devices.
  React.useEffect(() => {
    try {
      const saved = localStorage.getItem(`neutralwire:vote:${topic.topicId}`)
      if (saved === 'liked' || saved === 'disliked') {
        setLikeState(saved)
      } else {
        setLikeState(null)
      }
    } catch {
      // silent
    }
  }, [topic.topicId])

  const saveVote = (vote: 'liked' | 'disliked' | null) => {
    // Save to localStorage (instant, survives reload)
    try {
      if (vote === null) {
        localStorage.removeItem(`neutralwire:vote:${topic.topicId}`)
      } else {
        localStorage.setItem(`neutralwire:vote:${topic.topicId}`, vote)
      }
    } catch {
      // silent
    }
    // Also save to Firebase (syncs across devices) — fire and forget.
    // The SNAPSHOT rides along so Account → History can render the story
    // (title, image, summary, dates) without re-reading the archive.
    const deviceId = getDeviceId()
    if (deviceId) {
      fetch('/api/engagement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'topicVote',
          deviceId,
          topicId: topic.topicId,
          vote,
          snapshot: vote
            ? {
                t: topic.title || '',
                s: (topic.summary || '').slice(0, 200),
                i: typeof topic.imageUrl === 'string' ? topic.imageUrl : '',
                d: topic.latestSeen || topic.firstSeen || Date.now(),
              }
            : undefined,
        }),
      }).catch(() => {})
    }
  }
  // Only render time after mount — formatTime() is timezone-dependent and
  // would cause hydration mismatch (server uses UTC, client uses local TZ).
  const [mounted, setMounted] = React.useState(false)
  React.useEffect(() => setMounted(true), [])

  // Lock body scroll when open. On desktop this stops the wheel from
  // scroll-chaining through the page behind; on mobile it pins the feed
  // (scroll position + feed video state survive the read).
  //
  // ⚠ EXACTLY ONE lock effect may exist in this component. There used to be
  // two: the second snapshotted `prev` AFTER the first had already set
  // 'hidden', so on close it "restored" overflow:hidden — the homepage was
  // left permanently frozen (the "can't scroll after closing an article"
  // bug). This is the only place TopicDetail touches body scroll.
  React.useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [])

  // Push a history entry when the detail opens, so mobile swipe-back
  // closes the overlay instead of leaving the entire site.
  React.useEffect(() => {
    // Only push if we're not already on a ?topic= URL (avoid double-push
    // when opening via shared link).
    const url = new URL(window.location.href)
    if (url.searchParams.get('topic') !== topic.topicId) {
      url.searchParams.set('topic', topic.topicId)
      window.history.pushState({ detailOpen: true }, '', url.toString())
    }

    // Notify the PWA install prompt that a topic was opened. On mobile
    // this triggers the install popup (high-conversion moment — user is
    // engaged with a specific story).
    window.dispatchEvent(new CustomEvent('neutralwire:topic-opened'))

    const popstateHandler = () => {
      onClose()
    }
    window.addEventListener('popstate', popstateHandler)
    return () => {
      window.removeEventListener('popstate', popstateHandler)
    }
  }, [topic.topicId, onClose])

  // ── "Article read" signal (peak–end moment for the install prompt) ──
  // Fires ONCE per topic open when the reader either scrolls past ~65%
  // of this dialog's content or spends 45s+ with it open. This is the
  // moment research says motivation peaks (they just consumed something
  // they valued) → the best instant to offer the home-screen install.
  React.useEffect(() => {
    let fired = false
    const fire = () => {
      if (fired) return
      fired = true
      window.dispatchEvent(new CustomEvent('neutralwire:article-read'))
    }
    const container = document.querySelector(
      '[role="dialog"]',
    ) as HTMLElement | null
    if (container) {
      const onScroll = () => {
        if (fired) {
          container.removeEventListener('scroll', onScroll)
          return
        }
        const { scrollTop, clientHeight, scrollHeight } = container
        if (scrollHeight > 0 && (scrollTop + clientHeight) / scrollHeight >= 0.65) {
          fire()
        }
      }
      container.addEventListener('scroll', onScroll, { passive: true })
    }
    const timer = setTimeout(fire, 45 * 1000)
    return () => {
      clearTimeout(timer)
      fired = true // unmounted → never fire late
    }
  }, [topic.topicId])

  // Close on Escape.
  React.useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  // Reset image error state when topic changes.
  React.useEffect(() => {
    setImgError(false)
  }, [topic.topicId, topic.imageUrl])

  // ── Sticky Ask AI: detect when the original Ask AI button scrolls off ──
  // The moment the Ask AI button's top edge goes above the sticky top bar
  // (h-14 = 56px), we show the compact Ask AI button in the top bar.
  // This triggers as soon as the button leaves the viewport, NOT after
  // the entire summary card has scrolled past (which was the old behavior
  // that required scrolling to the bottom of the card).
  React.useEffect(() => {
    const container = dialogRef.current
    if (!container) return
    const onScroll = () => {
      const btn = askAiButtonRef.current
      if (!btn) {
        setAskAiSticky(false)
        return
      }
      // If the button's top edge is above the top bar (56px), it's
      // scrolled out of view → show the sticky button.
      const rect = btn.getBoundingClientRect()
      setAskAiSticky(rect.bottom < 56)
    }
    container.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => {
      container.removeEventListener('scroll', onScroll)
      window.removeEventListener('scroll', onScroll)
    }
  }, [topic.topicId])

  // ── Fetch the FULL topic (with articles) from /api/topic/[id] ──
  // The slim feed response (slim=1) strips the articles array to save
  // bandwidth. Without this fetch, the "All Sources" section would be
  // empty even though topic.coverage says there are sources — which was
  // the "sources not showing" bug.
  //
  // We fetch when:
  //  - articles is missing/empty (slim response), OR
  //  - articles length doesn't match coverage (partial/stale data)
  // Otherwise the topic already has its articles (e.g. opened from
  // archive or a non-slim fetch) and we skip the extra request.
  React.useEffect(() => {
    let cancelled = false
    const articleCount = Array.isArray(topic.articles) ? topic.articles.length : 0
    const needsFetch = articleCount === 0 || (topic.coverage > 0 && articleCount < topic.coverage)
    if (!needsFetch) {
      setDisplayTopic(null)
      return
    }
    ;(async () => {
      // Strategy: try /api/topic/[id] first (checks archive + cache).
      // If that fails or returns no articles, try fetching from /api/news
      // with slim=0 (no slim = includes articles) for each category.
      try {
        const res = await fetch(`/api/topic/${encodeURIComponent(topic.topicId)}`)
        if (!res.ok) return
        const data = await res.json()
        if (cancelled || !data.topic) return
        if (Array.isArray(data.topic.articles) && data.topic.articles.length > 0) {
          setDisplayTopic(data.topic as TopicArticle)
          return
        }
      } catch {
        // silent — try fallback below
      }

      // Fallback: fetch from /api/news with slim=0 for common categories.
      // This catches topics that are in the live cache but not in the archive.
      if (cancelled) return
      const newsCats = ['top', 'relevant', 'world', 'politics', 'business', 'technology', 'science', 'health', 'sports']
      const country = typeof window !== 'undefined' ? (localStorage.getItem('neutralwire:country-manual') || localStorage.getItem('neutralwire:country') || '') : ''

      for (const cat of newsCats) {
        if (cancelled) return
        try {
          const params = new URLSearchParams({ category: cat, limit: '40', minCoverage: '1' })
          // For virtual categories, add country
          if ((cat === 'relevant' || cat === 'mycountry') && country) {
            try {
              const parsed = JSON.parse(country)
              if (parsed?.info?.code) params.set('country', parsed.info.code)
            } catch {}
          }
          const newsRes = await fetch(`/api/news?${params.toString()}`)
          if (!newsRes.ok) continue
          const newsData = await newsRes.json()
          const found = (newsData.topics || []).find((t: TopicArticle) => t.topicId === topic.topicId)
          if (found && Array.isArray(found.articles) && found.articles.length > 0) {
            if (!cancelled) setDisplayTopic(found)
            return
          }
        } catch {
          // continue to next category
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [topic.topicId, topic.articles, topic.coverage])

  // Fetch neutral summary.
  //
  // OFFLINE SUPPORT: We try GET /api/summary?topicId=xxx FIRST. The
  // Service Worker caches GET responses with SWR — so if the user has
  // ever opened this topic before (online), the summary is cached and
  // works OFFLINE. The POST endpoint (which generates new summaries)
  // is NOT cached by the SW because it's a POST request.
  //
  // Flow:
  //   1. GET /api/summary?topicId=xxx → if 200, use it (cached, offline-capable)
  //   2. If 404 (not generated yet), POST to generate it (online only)
  //   3. If POST also fails (offline + never cached), the summary card is
  //      simply hidden — sources render below.
  //
  // NO RE-FETCH CHURN (Nov 2026): this effect also re-runs when the
  // articles array identity changes (the /api/topic backfill landing
  // for deep-link opens). That used to restart the whole GET→POST cycle
  // and tear a just-displayed summary back down to the skeleton while
  // the POST re-ran — the "it keeps trying to generate and never gives
  // me a summary" report. One fetch cycle per topic per mount is
  // enough: the server backfills articles itself (session57), so the
  // slim first request already generates from the real coverage.
  const summaryStartedForRef = React.useRef<string | null>(null)
  React.useEffect(() => {
    // Already fetched (or fetching) for THIS topic? Nothing to redo.
    if (summaryStartedForRef.current === topic.topicId) {
      setSummaryLoading(false)
      return
    }
    summaryStartedForRef.current = topic.topicId
    let cancelled = false
    let upgradeTimer: ReturnType<typeof setTimeout> | null = null
    setSummaryLoading(true)
    setSummaryError(null)

    // ── BACKGROUND UPGRADE (Nov 2026 — the "trashy summary from the
    // outlet" report) ──
    // When the POST could only produce the EXTRACTIVE fallback, every AI
    // provider was rate-limited at that moment. The server's interactive
    // backoff lapses after 60s, so ONE delayed retry ~65s later usually
    // lands in a recovered quota window and silently swaps in the REAL
    // summary the user is still reading past. The owner explicitly
    // prefers waiting over junk text. No retry loop — a single shot.
    const scheduleFallbackUpgrade = () => {
      upgradeTimer = setTimeout(async () => {
        if (cancelled) return
        try {
          const res = await fetch('/api/summary', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              topicId: topic.topicId,
              title: topic.title,
              topicSummary: topic.summary || '',
              articles: (topic.articles || []).map((a) => ({
                title: a.title,
                description: a.description,
                sourceName: a.sourceName,
                leaning: a.leaning,
              })),
            }),
          })
          if (!res.ok) return
          const data = await res.json()
          // Only swap when the retry produced a REAL (non-fallback)
          // summary — otherwise keep the text already displayed.
          if (!cancelled && data.summary && data.fallback !== true && !isTemplateSummary(data.summary)) {
            setSummary(data.summary)
          }
        } catch {
          // best-effort upgrade — silent
        }
      }, 65_000)
    }

    ;(async () => {
      // Step 1: Try GET first (SW-cached, works offline)
      try {
        const getRes = await fetch(`/api/summary?topicId=${encodeURIComponent(topic.topicId)}`, {
          cache: 'no-store',
        })
        if (getRes.ok) {
          const data = await getRes.json()
          if (!cancelled && data.summary) {
            setSummary(data.summary)
            setSummaryLoading(false)
            return
          }
        }
      } catch {
        // GET failed (offline + not cached, or network error) — fall through to POST
      }

      // Step 2: GET didn't find it — POST to generate (online only)
      try {
        const res = await fetch('/api/summary', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            topicId: topic.topicId,
            title: topic.title,
            // Send the topic's own summary as a fallback context for when
            // articles is empty (e.g. topic loaded from archive without
            // the full articles array).
            topicSummary: topic.summary || '',
            articles: (topic.articles || []).map((a) => ({
              title: a.title,
              description: a.description,
              sourceName: a.sourceName,
              leaning: a.leaning,
            })),
          }),
        })
        const data = await res.json()
        if (cancelled) return
        if (!res.ok || data.error) {
          throw new Error(data.error || 'Failed to generate summary')
        }
        // Quality gate: empty or TEMPLATE junk (the banned "Why It Matters:
        // This story was covered by NeutralWire…" filler / old marker
        // phrases) is never shown — hide the card instead.
        // `fallback: true` (the extractive summary built from the topic's
        // REAL articles) IS shown: it is genuine content assembled from
        // the actual coverage, not fabricated filler, and it is exactly
        // what keeps every summary loading during a total AI-provider
        // outage. It is never persisted server-side, so the next caller
        // still retries the LLM and upgrades to the real summary.
        if (!data.summary || isTemplateSummary(data.summary)) {
          setSummary(null)
          setSummaryLoading(false)
          return
        }
        setSummary(data.summary)
        // Extractive fallback shown → schedule the one-shot upgrade retry
        // (a REAL summary would have data.fallback !== true).
        if (data.fallback === true) scheduleFallbackUpgrade()
      } catch (err) {
        if (cancelled) return
        setSummaryError(err instanceof Error ? err.message : 'Unknown error')
      } finally {
        if (!cancelled) setSummaryLoading(false)
      }
    })()

    return () => {
      cancelled = true
      if (upgradeTimer) clearTimeout(upgradeTimer)
    }
  }, [topic.topicId, topic.title, topic.articles])

  const handleShare = async () => {
    // Share ONLY the URL — no title, no summary text.
    // Some apps (WhatsApp, Messages) append the `text` field to the URL
    // which looks messy. Sending just the URL keeps shares clean.
    const shareUrl = `${window.location.origin}/?topic=${topic.topicId}`
    const shareData = {
      title: 'NeutralWire',
      url: shareUrl,
      // No `text` field — only the URL gets shared
    }
    // Track engagement: sharing is a strong signal (+15 per sector)
    const deviceId = getDeviceId()
    if (deviceId) {
      bumpEngagementForTopic(deviceId, topic.title, topic.summary || '', 'share', { topicId: topic.topicId }).catch(() => {})
    }
    try {
      if (navigator.share) {
        await navigator.share(shareData)
      } else {
        // Clipboard fallback — also just the URL, no title/text
        await navigator.clipboard.writeText(shareUrl)
        setShared(true)
        setTimeout(() => setShared(false), 2000)
      }
    } catch {
      // User cancelled or clipboard failed — silent.
    }
  }

  const handleLike = () => {
    const newVote = likeState === 'liked' ? null : 'liked'
    setLikeState(newVote)
    saveVote(newVote)
    const deviceId = getDeviceId()
    if (deviceId && newVote === 'liked') {
      bumpEngagementForTopic(deviceId, topic.title, topic.summary || '', 'like', { topicId: topic.topicId }).catch(() => {})
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('neutralwire:engagement-changed'))
      }, 300)
    }
  }

  const handleDislike = () => {
    const newVote = likeState === 'disliked' ? null : 'disliked'
    setLikeState(newVote)
    saveVote(newVote)
    const deviceId = getDeviceId()
    if (deviceId && newVote === 'disliked') {
      bumpEngagementForTopic(deviceId, topic.title, topic.summary || '', 'dislike', { topicId: topic.topicId }).catch(() => {})
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('neutralwire:engagement-changed'))
      }, 300)
      // ── Dynamic country-news count ──
      // If the user disliked a GDELT-sourced country story (topicId starts
      // with 'g'), decrease the count of country stories to show in Relevant
      // (min 0). This adapts the mix — disliking country stories → fewer appear.
      if (topic.topicId.startsWith('g')) {
        import('@/lib/user-interests').then(({ bumpCountryNewsCount }) => {
          const newCount = bumpCountryNewsCount(-1)
          window.dispatchEvent(new CustomEvent('neutralwire:engagement-changed'))
          return newCount
        }).catch(() => {})
      }
    }
  }

  // ── AUTO-PRESS the like button (notification Like tap) ──
  // Runs ONCE when the overlay mounts with autoLike=true. Skips when a
  // vote already exists (idempotent — a second tap of a notification can
  // never double-count). The 650ms delay lets the article render first so
  // the user actually SEES the thumbs-up pop green in the top bar, then
  // the banner confirms what happened.
  React.useEffect(() => {
    if (!autoLike) return
    let timer: ReturnType<typeof setTimeout> | null = null
    try {
      const saved = localStorage.getItem(`neutralwire:vote:${topic.topicId}`)
      if (saved === 'liked' || saved === 'disliked') return
    } catch {
      // localStorage unavailable — still auto-press (vote won't persist)
    }
    timer = setTimeout(() => {
      handleLike()
      setAutoLikedToast(true)
      setTimeout(() => setAutoLikedToast(false), 3200)
    }, 650)
    return () => {
      if (timer) clearTimeout(timer)
    }
  }, [autoLike, topic.topicId])

  const total = topic.leanLeft + topic.leanCenter + topic.leanRight
  // Safe image URL — malformed cache entries (non-string) degrade to null
  // instead of breaking the img src / encodeURIComponent below.
  const imageUrl = safeImageUrl(topic.imageUrl)
  const showImage = imageUrl && !imgError

  // Use displayTopic's articles (fetched from /api/topic/[id] if the slim
  // feed response didn't include them). This prevents the "sources not
  // showing" bug where the slim response stripped the articles array.
  // displayTopic may be null if the fetch hasn't completed or wasn't needed.
  const articles = dedupeArticles((displayTopic?.articles || topic.articles || []) as TopicArticle['articles'])
  const articleCount = articles.length

  // Group articles by leaning for display.
  const leftArticles = articles.filter((a) => a.leaning === 'left')
  const centerArticles = articles.filter((a) => a.leaning === 'center')
  const rightArticles = articles.filter((a) => a.leaning === 'right')

  // ── Broken topic detection ──
  // If both the summary AND sources failed to load (after all fetch
  // attempts), report the topic as broken so the parent removes it
  // from the feed. This prevents other users from seeing empty articles.
  // We wait until BOTH fetches complete (not loading) before reporting.
  React.useEffect(() => {
    if (!onReportBroken) return
    if (summaryLoading) return // summary fetch still in progress
    // Check if articles are also empty (displayTopic fetch completed but
    // found nothing — displayTopic is null when fetch completed with no
    // results OR when articles were already present)
    const hasArticles = leftArticles.length + centerArticles.length + rightArticles.length > 0
    const hasSummary = !summaryError && summary && summary.length > 20
    if (!hasArticles && !hasSummary) {
      // Both failed — report broken after a short delay (lets the user
      // see the error state briefly before the detail closes)
      const timer = setTimeout(() => {
        onReportBroken(topic.topicId)
        onClose()
      }, 3000)
      return () => clearTimeout(timer)
    }
  }, [summaryLoading, summaryError, summary, leftArticles.length, centerArticles.length, rightArticles.length, onReportBroken, topic.topicId, onClose])

  // ── Desktop full page vs mobile sheet ──
  // Captured ONCE at mount (this component only renders client-side after
  // a user interaction, so window always exists). Below lg the article is
  // a full-screen opaque sheet that slides up over the feed; at lg+ it is a
  // FULL PAGE — the article takes over the entire viewport, edge to edge,
  // like a real news-site article page, with the content centered in a
  // comfortable reading column. ESC / Close button / pulling the top bar
  // down / the browser back button all close it.
  const desktopPage =
    typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches

  return (
    // ── Page layer ──
    // Mobile: fully transparent (no bg, no events) — the card IS the screen
    // and slides over the live feed, exactly like the old single-sheet UX.
    // Desktop: the inner card fills the whole viewport as an opaque article
    // page — no backdrop, no floating card, no dimmed feed behind it. No
    // transform/will-change here so fixed descendants (the portaled Ask-AI
    // panel at z-[80]) can never get trapped.
    <motion.div
      className="fixed inset-0 z-50"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
    <motion.div
      ref={dialogRef}
      className="h-full overflow-y-auto overscroll-contain bg-background"
      role="dialog"
      aria-modal="true"
      aria-label={topic.title}
      // SHEET SLIDE-UP (mobile) / PAGE RISE (desktop).
      // Mobile: the article rises over the feed as one opaque sheet
      // (transform only — never an opacity crossfade; a screen-wide
      // half-transparent solid reads as a flash on phones). Desktop: the
      // full page fades + rises into place and settles — a real page
      // transition, not a floating modal over a dimmed feed.
      initial={desktopPage ? { opacity: 0, y: 24 } : { y: '100%' }}
      animate={desktopPage ? { opacity: 1, y: 0 } : { y: 0 }}
      exit={desktopPage ? { opacity: 0, y: 24 } : { y: '100%' }}
      transition={
        desktopPage
          ? { duration: 0.25, ease: [0.16, 1, 0.3, 1] }
          : { duration: 0.34, ease: [0.32, 0.72, 0, 1] }
      }
      style={{ willChange: 'transform' }}
      // Swipe-down-to-close (mobile) / pull-the-top-bar (desktop, works
      // with the mouse too): vertical drag is armed but ONLY starts from
      // the top bar (dragListener=false; the bar calls dragControls.start
      // on its own pointerdown). Constraints pin the sheet to the viewport
      // with a soft bottom elastic — pulling down rubber-bands, and
      // crossing the threshold in onDragEnd closes it.
      drag="y"
      dragListener={false}
      dragControls={dragControls}
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0, bottom: 0.6 }}
      dragMomentum={false}
      onDragEnd={handleDragEnd}
    >
      {/* Sticky top bar: Close (left) | right group (ml-auto) → like/dislike + Share + Ask AI(sticky)
          The .glass class activates the platform-specific backdrop blur + bg
          opacity (frosted on Android, liquid on Apple, fallback to the
          inline bg-background/95 backdrop-blur on other platforms).

          SWIPE-DOWN HANDLE: pointerdown anywhere on the bar (except its
          buttons/links) starts the sheet drag — pull down to dismiss the
          article. touch-action:none stops the touch scroll from claiming
          the gesture before the drag can begin; taps on buttons still
          click normally (they never enter the drag). The little grabber
          pill at the top centre is the visual affordance. */}
      <motion.div
        className="glass sticky top-0 z-10 border-b bg-background/95 backdrop-blur"
        style={{ touchAction: 'none', cursor: 'grab' }}
        onPointerDown={(e) => {
          // Don't hijack presses on the bar's own controls.
          if ((e.target as HTMLElement).closest('button, a, input, textarea')) return
          dragControls.start(e)
        }}
      >
        {/* Grabber strip — the "pull me down" affordance (touch devices
            only; desktop reads the bar's grab cursor + backdrop instead).
            The pill lives in its OWN 12px row ABOVE the button row (it used
            to be absolutely positioned at the bar's vertical centre, where
            the like/dislike group reached the middle on narrow phones and
            visually collided with it). 12 + 44 = 56px — the same total
            height the sticky-Ask-AI scroll logic (rect.bottom < 56)
            expects. */}
        <div className="flex h-3 items-center justify-center lg:hidden" aria-hidden="true">
          <div className="h-1 w-9 rounded-full bg-foreground/20" />
        </div>
        {/* Full-page article (lg+): the glass bar spans the viewport; its
            controls align to the SAME max-w-3xl reading column as the
            article text below — a real article-page header. */}
        <div className="mx-auto flex h-11 w-full max-w-3xl items-center gap-2 px-4 lg:px-6">
        <Button variant="ghost" size="sm" onClick={onClose} className="gap-1.5 flex-shrink-0">
          <X className="h-4 w-4" />
          <span className="hidden sm:inline">Close</span>
        </Button>

        {/* Right group: like/dislike + Share + sticky Ask AI.
            Uses ml-auto so the whole group sits on the RIGHT side of the
            bar. When the sticky Ask AI button appears (on scroll), it
            slides in to the LEFT of the like/share group — the group
            shifts left just enough to make room, not all the way left.
            MOBILE OVERFLOW FIX (historical): min-w-0 + flex-shrink on the
            group; the sticky Ask AI is ICON-ONLY below sm (max-w-9 ≈ 36px
            instead of 128px) and the Share label folds away while
            askAiSticky is true on phones — the bar then fits Close +
            AskAI + like/share + Export on a 360px screen without
            squeezing anything.
            NON-ULTRA (owner request): the Export button never renders, so
            there is room to spare — the Ask AI wordmark stays and the
            Share label NEVER folds. Compacting only applies to
            Ultra/donation (see compactBar above). */}
        <div className="ml-auto flex min-w-0 items-center gap-2">
          {/* ── Sticky Ask AI button ──
              Sits to the LEFT of like/share (inside the right group).
              Appears ONLY when the user scrolls past the original Ask AI
              button. Fades + slides in from the right. Icon-only on phones
              (the wordmark joins from sm up) so it costs 36px, not 128px
              — in compactBar mode only; non-ultra keeps the full label. */}
          <div
            className={`overflow-hidden transition-all duration-300 flex-shrink-0 ${
              askAiSticky
                ? compactBar
                  ? 'max-w-9 sm:max-w-32 opacity-100'
                  : 'max-w-32 opacity-100'
                : 'max-w-0 opacity-0'
            }`}
          >
            <button
              type="button"
              onClick={() => setAskAiOpen(true)}
              className="flex items-center gap-1.5 rounded-full p-[2px] bg-gradient-to-r from-purple-500 via-blue-500 to-cyan-400 hover:opacity-90 transition-opacity whitespace-nowrap"
              aria-label="Ask AI about this story"
            >
              <span className="flex items-center gap-1.5 rounded-full bg-background px-2 sm:px-3 py-1.5 text-xs font-semibold">
                <MessageCircle className="h-3.5 w-3.5 text-purple-500" />
                <span className={compactBar ? 'hidden sm:inline' : ''}>Ask AI</span>
              </span>
            </button>
          </div>

          {/* Like + Dislike buttons */}
          <div className="flex items-center gap-1 rounded-full border bg-muted/40 p-0.5">
            <motion.button
              type="button"
              onClick={handleLike}
              whileTap={{ scale: 1.2 }}
              transition={{ duration: 0.15, ease: 'easeOut' }}
              className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                likeState === 'liked'
                  ? 'bg-emerald-500 text-white'
                  : 'text-muted-foreground hover:bg-emerald-500/10 hover:text-emerald-600'
              }`}
              aria-label="Interested in this story"
              title="Interested — more stories like this"
            >
              <ThumbsUp className="h-4 w-4" />
            </motion.button>
            <motion.button
              type="button"
              onClick={handleDislike}
              whileTap={{ scale: 1.2 }}
              transition={{ duration: 0.15, ease: 'easeOut' }}
              className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                likeState === 'disliked'
                  ? 'bg-rose-500 text-white'
                  : 'text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600'
              }`}
              aria-label="Not interested in this story"
              title="Not interested — fewer stories like this"
            >
              <ThumbsDown className="h-4 w-4" />
            </motion.button>
          </div>
          <button
            type="button"
            onClick={handleShare}
            // Different gradient from the Ask AI button (which is
            // purple→blue→cyan). Share uses amber→orange→rose so the two
            // CTAs are visually distinct.
            className="flex items-center gap-1.5 rounded-full p-[2px] bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 hover:opacity-90 transition-opacity shadow-sm flex-shrink-0"
            aria-label="Share this story"
          >
            <span className="flex items-center gap-1.5 rounded-full bg-background px-2.5 sm:px-4 py-1.5 text-xs font-semibold">
              <AnimatePresence mode="wait" initial={false}>
                {shared ? (
                  <motion.span
                    key="copied"
                    initial={{ scale: 0, rotate: -90, opacity: 0 }}
                    animate={{ scale: 1, rotate: 0, opacity: 1 }}
                    exit={{ scale: 0, rotate: 90, opacity: 0 }}
                    transition={{ duration: 0.2, ease: 'easeOut' }}
                    className="flex items-center gap-1.5"
                  >
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                    <span>Copied!</span>
                  </motion.span>
                ) : (
                  <motion.span
                    key="share"
                    initial={{ scale: 0, rotate: 90, opacity: 0 }}
                    animate={{ scale: 1, rotate: 0, opacity: 1 }}
                    exit={{ scale: 0, rotate: -90, opacity: 0 }}
                    transition={{ duration: 0.2, ease: 'easeOut' }}
                    className="flex items-center gap-1.5"
                  >
                    <Share2 className="h-3.5 w-3.5 text-orange-500" />
                    {/* "Share" wordmark on all viewports EXCEPT phones in
                        compactBar mode (Ultra/donation — the mobile overflow
                        fix, the label folds exactly when the bar is at its
                        fullest). Non-ultra keeps the label everywhere. */}
                    <span className={compactBar && askAiSticky ? 'hidden sm:inline' : ''}>Share</span>
                  </motion.span>
                )}
              </AnimatePresence>
            </span>
          </button>

          {/* Export / download (Ultra) — Markdown, text or JSON file of
              the full story: title, neutral summary, bias split, every
              source + links. */}
          <ExportButton topicId={topic.topicId} />
        </div>
        </div>
      </motion.div>

      <div className="mx-auto max-w-3xl px-4 py-6 lg:px-6 lg:py-8">
        {/* ── Auto-like confirmation banner (notification Like tap) ──
            Appears when the like button was pressed FOR the user — confirms
            what happened and that similar stories will rank higher. */}
        <AnimatePresence>
          {autoLikedToast && (
            <motion.div
              initial={{ opacity: 0, y: -12, height: 0 }}
              animate={{ opacity: 1, y: 0, height: 'auto' }}
              exit={{ opacity: 0, y: -12, height: 0 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              className="mb-4 overflow-hidden"
            >
              <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
                  <ThumbsUp className="h-3.5 w-3.5" />
                </span>
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  Liked — you'll see more stories like this, and it ranks a bit
                  higher for everyone.
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Header */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Badge variant="secondary" className="text-[10px]">
            {articleCount} {articleCount === 1 ? 'outlet' : 'outlets'}
          </Badge>
          {/* Total articles + distinct newsrooms (like Ground News).
              Only shown for GDELT-sourced topics (mycountry).
              NOTE the (x ?? 0) > 0 guard: a bare `x && x > 0` renders a
              literal "0" into the page when the value is 0 — that was the
              stray 0 users saw next to the date. */}
          {(topic.totalArticles ?? 0) > 0 && (
            <span className="text-[11px] text-muted-foreground">
              {topic.totalArticles} articles · {topic.totalNewsrooms} distinct newsrooms
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-sm font-medium text-foreground">
            <Clock className="h-3.5 w-3.5 text-muted-foreground" />
            {mounted ? formatTime(topic.latestSeen) : ""}
          </span>
          {(topic.localCoverage ?? 0) > 0 && (
            <Badge variant="outline" className="text-[10px]">
              {topic.localCoverage} local
            </Badge>
          )}
          {/* View sources button — on the right of the date/time */}
          <button
            type="button"
            onClick={() => {
              const sourcesEl = document.getElementById('all-sources')
              if (sourcesEl) {
                sourcesEl.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
            }}
            className="ml-auto text-xs font-medium text-foreground underline-offset-2 hover:underline"
          >
            View sources
          </button>
        </div>

        <h1 className="mb-2 text-2xl font-bold leading-tight md:text-3xl">
          {topic.title}
        </h1>

        {/* Why this story — the one-line reason it is in the feed. */}
        <p className="mb-4 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
          <strong className="text-foreground">Why this story:</strong>{' '}
          {articleCount > 0
            ? `${articleCount} ${articleCount === 1 ? 'outlet' : 'outlets'} covered it (${leftArticles.length} left, ${centerArticles.length} centre, ${rightArticles.length} right) — compare their headlines below.`
            : 'It is in your feed, but no outlet coverage is loaded yet.'}
        </p>

        {/* Image */}
        {showImage && (
          <div className="relative mb-6 aspect-[16/9] w-full overflow-hidden rounded-lg bg-muted">
            {/* Image entrance: subtle zoom-in (scale 1.05 → 1) over 0.5s
                when the detail opens. The overflow-hidden parent clips the
                overflow so the image doesn't bleed outside the rounded box
                during the zoom. */}
            <motion.img
              src={
                imgUseProxy
                  ? `/api/img?url=${encodeURIComponent(imageUrl!)}`
                  : imageUrl!
              }
              alt=""
              className="h-full w-full object-cover"
              initial={{ scale: 1.05 }}
              animate={{ scale: 1 }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              // Load directly from the publisher (no Vercel function). Only
              // fall back to the image proxy when the direct load is blocked.
              onError={() => {
                if (!imgUseProxy) setImgUseProxy(true)
                else setImgError(true)
              }}
            />
            {/* Corner badges on the hero image: the NW brand mark keeps the
                bottom-RIGHT corner; the experimental Watch pill owns the
                bottom-LEFT corner (user request: watch only inside the
                article — never on the home feed — on the left side of the
                image). The pill positions itself absolutely. */}
            <div className="pointer-events-none absolute bottom-2 right-2 z-[1] flex items-center gap-1.5 rounded-lg bg-black/55 py-1 pl-1.5 pr-2 backdrop-blur-[2px]">
              <img src="/icon-192.png" alt="" className="h-4 w-4 rounded-[4px]" />
              <span className="text-[10px] font-extrabold uppercase leading-none tracking-[0.14em] text-white">
                NeutralWire
              </span>
            </div>
            {videoWatchOn && !videoOpen && !handedOffVideo && <WatchPill onClick={() => setVideoOpen(true)} />}
            {/* The video plays INSIDE the news image (user request — no
                popup): the InlineVideo overlay swaps the photo for the
                embedded player; its close square restores the image.
                Opened from a preview click → the handed-off video starts
                playing immediately (autoplay, no fetch/loading state). */}
            {videoWatchOn && (videoOpen || handedOffVideo) && (
              <InlineVideo
                topicId={topic.topicId}
                storyTitle={topic.title}
                initialVideo={handedOffVideo ?? undefined}
                onClose={() => {
                  // The handoff is one-shot: closing the player must
                  // really close it — dropping the handed-off video (and
                  // videoOpen) lets the Watch square come back.
                  setVideoOpen(false)
                  setHandedOffVideo(null)
                }}
              />
            )}
          </div>
        )}

        {/* Bias bar */}
        <div className="mb-6">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Coverage across the spectrum</h2>
            <span className="text-[11px] text-muted-foreground">
              {total} {total === 1 ? 'article' : 'articles'}
            </span>
          </div>
          <BiasBar
            left={topic.leanLeft}
            center={topic.leanCenter}
            right={topic.leanRight}
            showLabels
          />
          {/* Bias legend — each dot pops in with a tiny stagger so the
              legend feels alive when the article opens. */}
          <div className="mt-2 flex flex-wrap items-center gap-3 text-[10px] text-muted-foreground">
            {[
              { cls: 'bg-blue-500', label: `Left (${topic.leanLeft})` },
              { cls: 'bg-zinc-500', label: `Center (${topic.leanCenter})` },
              { cls: 'bg-red-500', label: `Right (${topic.leanRight})` },
            ].map((dot, i) => (
              <motion.span
                key={dot.label}
                initial={{ opacity: 0, scale: 0.7 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{
                  duration: 0.25,
                  delay: 0.15 + i * 0.07,
                  ease: [0.34, 1.56, 0.64, 1],
                }}
                className="flex items-center gap-1.5"
              >
                <span className={`h-2 w-2 rounded-full ${dot.cls}`} />
                {dot.label}
              </motion.span>
            ))}
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
            <strong className="font-semibold">Why these labels:</strong>{' '}
            Left, centre and right describe each outlet&apos;s general editorial
            stance (Media Bias/Fact Check), not the facts of this story.{' '}
            <a href="/about" className="underline underline-offset-2 hover:text-foreground">
              How labels work
            </a>
          </p>
        </div>

        {/* Sources grouped by leaning */}
        <div id="all-sources" className="space-y-4 scroll-mt-20">
          <h2 className="text-sm font-semibold">All Sources</h2>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            <strong className="font-semibold">Why these labels:</strong> the
            Left / Center / Right label on each outlet shows its general
            editorial lean from Media Bias/Fact Check. It is not a score of
            this article. Tap a source name to see its factuality reason.
          </p>

          {leftArticles.length > 0 && (
            <SourceGroup
              label="Left"
              count={leftArticles.length}
              color="text-blue-600 dark:text-blue-400"
              articles={leftArticles}
            />
          )}
          {centerArticles.length > 0 && (
            <SourceGroup
              label="Center"
              count={centerArticles.length}
              color="text-zinc-600 dark:text-zinc-400"
              articles={centerArticles}
            />
          )}
          {rightArticles.length > 0 && (
            <SourceGroup
              label="Right"
              count={rightArticles.length}
              color="text-red-600 dark:text-red-400"
              articles={rightArticles}
            />
          )}

          {/* Explicit no-coverage state for any side that has no outlets yet. */}
          {leftArticles.length === 0 && centerArticles.length > 0 && (
            <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
              No coverage from left-leaning outlets yet.
            </p>
          )}
          {centerArticles.length === 0 && leftArticles.length > 0 && (
            <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
              No coverage from centre outlets yet.
            </p>
          )}
          {rightArticles.length === 0 && leftArticles.length > 0 && (
            <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
              No coverage from right-leaning outlets yet.
            </p>
          )}

          {/* If NO articles loaded at all (after all fetches), show a message. */}
          {leftArticles.length === 0 && centerArticles.length === 0 && rightArticles.length === 0 && (
            <div className="rounded-lg border border-dashed border-border p-6 text-center">
              <p className="text-sm font-semibold text-foreground">No coverage yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                No outlet in our source list has reported this story yet.
              </p>
            </div>
          )}
        </div>
        {/* Neutral in-depth summary — hidden entirely if generation fails.
            Session58 (owner: "remove the writing the summary, it was good
            before"): the interim wire-snippet + "Writing the full summary…"
            chip is gone. The good pre-57b behaviour is restored — the
            shape-stable shimmer skeleton (desktop + mobile) while the real
            summary generates, the full summary when it lands, and the card
            hidden when there is none — while KEEPING the session57b fixes
            that actually mattered: one fetch cycle per topic per mount
            (no re-generation churn) and the shared SummarySkeleton. */}
        {summaryLoading ? (
          <Card className="mb-6 gap-0 p-5 md:p-6">
            <div className="mb-3 flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-muted-foreground" />
              <h2 className="text-base font-bold">Neutral Summary</h2>
              <button
                ref={askAiButtonRef}
                onClick={() => setAskAiOpen(true)}
                className="ml-auto flex items-center gap-1.5 rounded-full p-[2px] bg-gradient-to-r from-purple-500 via-blue-500 to-cyan-400 hover:opacity-90 transition-opacity"
              >
                <span className="flex items-center gap-1.5 rounded-full bg-background px-4 py-1.5 text-xs font-semibold">
                  <MessageCircle className="h-3.5 w-3.5 text-purple-500" />
                  Ask AI
                </span>
              </button>
            </div>
            <SummarySkeleton />
          </Card>
        ) : summary && !summaryError ? (
          <Card className="mb-6 gap-0 p-5 md:p-6">
            <div className="mb-3 flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-muted-foreground" />
              <h2 className="text-base font-bold">Neutral Summary</h2>
              <button
                ref={askAiButtonRef}
                onClick={() => setAskAiOpen(true)}
                className="ml-auto flex items-center gap-1.5 rounded-full p-[2px] bg-gradient-to-r from-purple-500 via-blue-500 to-cyan-400 hover:opacity-90 transition-opacity"
              >
                <span className="flex items-center gap-1.5 rounded-full bg-background px-4 py-1.5 text-xs font-semibold">
                  <MessageCircle className="h-3.5 w-3.5 text-purple-500" />
                  Ask AI
                </span>
              </button>
            </div>
            <motion.div
              // [&>*:first-child]:!mt-0 — the sub-headings (h3) carry mt-5
              // for spacing BETWEEN sections of the summary; on the FIRST
              // element that stacked with the header's mb-3 into a ~36px
              // void between "Neutral Summary" and its text (the gap the
              // users reported). Zero out the first child's top margin.
              className="space-y-4 text-base leading-relaxed text-foreground/90 md:text-[17px] md:leading-[1.7]"
              initial="hidden"
              animate="show"
              variants={{
                hidden: {},
                show: { transition: { staggerChildren: 0.07, delayChildren: 0.04 } },
              }}
            >
              {(() => {
                // The LLM may use \n\n or \n between heading and paragraph.
                // Normalise: split on \n\n first, then within each chunk,
                // if it starts with a known heading pattern, split that off.
                const knownHeadings = [
                  'The Big Picture', 'Why It Matters',
                  'How Different Outlets Are Covering It',
                  'What Happens Next',
                  'What Happened', 'The Context', 'Background',
                  'Different Perspectives', 'Reactions',
                  'Why It Matters', 'Key Facts', 'Analysis', 'Impact',
                ]
                const headingRe = new RegExp(
                  `^\\*?\\*?(${knownHeadings.join('|')})\\*?\\*?\\s*\\n`,
                  'i',
                )

                const chunks = summary?.split('\n\n') || []
                const elements: React.ReactNode[] = []
                // Shared stagger item — every heading + paragraph rises in
                // one after another instead of the whole block appearing at once.
                const summaryItem = {
                  hidden: { opacity: 0, y: 6 },
                  show: {
                    opacity: 1,
                    y: 0,
                    transition: { duration: 0.28, ease: 'easeOut' as const },
                  },
                }

                chunks.forEach((chunk, i) => {
                  // Check for **bold** heading on its own line.
                  const boldMatch = chunk.match(/^\*\*(.+)\*\*$/)
                  if (boldMatch) {
                    // The FIRST element gets no top margin — mt-5 exists
                    // to separate summary sections; stacked on the header
                    // it produced the oversized gap users reported.
                    const isFirst = elements.length === 0
                    elements.push(
                      <motion.h3 key={`h-${i}`} variants={summaryItem} className={cn('text-lg font-bold text-foreground mb-1', !isFirst && 'mt-5')}>
                        {boldMatch[1]}
                      </motion.h3>,
                    )
                    return
                  }

                  // Check for known heading at the start of the chunk
                  // followed by \n and then the paragraph.
                  const headingMatch = chunk.match(headingRe)
                  if (headingMatch) {
                    const heading = headingMatch[1]
                    const rest = chunk.slice(headingMatch[0].length)
                    const isFirst = elements.length === 0
                    elements.push(
                      <motion.h3 key={`h-${i}`} variants={summaryItem} className={cn('text-lg font-bold text-foreground mb-1', !isFirst && 'mt-5')}>
                        {heading}
                      </motion.h3>,
                    )
                    if (rest.trim()) {
                      elements.push(<motion.p key={`p-${i}`} variants={summaryItem}>{rest.trim()}</motion.p>)
                    }
                    return
                  }

                  // Also handle inline bold within paragraphs.
                  const parts = chunk.split(/(\*\*[^*]+\*\*)/g)
                  if (parts.length > 1) {
                    elements.push(
                      <motion.p key={`p-${i}`} variants={summaryItem}>
                        {parts.map((part, j) => {
                          const inlineBold = part.match(/^\*\*(.+)\*\*$/)
                          if (inlineBold) {
                            return <strong key={j} className="font-bold text-foreground">{inlineBold[1]}</strong>
                          }
                          return <span key={j}>{part}</span>
                        })}
                      </motion.p>,
                    )
                    return
                  }

                  elements.push(<motion.p key={`p-${i}`} variants={summaryItem}>{chunk}</motion.p>)
                })

                return elements
              })()}
            </motion.div>
          </Card>
        ) : null}


      </div>

      {/* Ask AI panel */}
      {askAiOpen && (
        <AskAiPanel
          topic={topic}
          summary={summary}
          onClose={() => setAskAiOpen(false)}
        />
      )}
    </motion.div>
    </motion.div>
  )
}

// ── Ask AI Panel ──
function AskAiPanel({
  topic,
  summary,
  onClose,
}: {
  topic: TopicArticle
  summary: string | null
  onClose: () => void
}) {
  const [messages, setMessages] = React.useState<Array<{ role: 'user' | 'assistant'; content: string; model?: string }>>([])
  const [input, setInput] = React.useState('')
  const [loading, setLoading] = React.useState(false)
  const [debugMode, setDebugMode] = React.useState(false)

  const handleSend = async () => {
    const question = input.trim()
    if (!question || loading) return

    // Check for debug mode toggle
    if (question.toLowerCase() === 'advityaisland') {
      setDebugMode((v) => !v)
      setInput('')
      setMessages((m) => [...m, { role: 'assistant', content: debugMode ? 'Debug mode OFF.' : 'Debug mode ON. You will now see which AI model answers each message.' }])
      return
    }

    setInput('')
    setMessages((m) => [...m, { role: 'user', content: question }])
    setLoading(true)

    // Track engagement: asking AI is a strong interest signal (+10)
    const deviceId = getDeviceId()
    if (deviceId) {
      bumpEngagementForTopic(deviceId, topic.title, topic.summary || '', 'ai', { topicId: topic.topicId }).catch(() => {})
      // Notify the news page to refresh its engagement cache
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('neutralwire:engagement-changed'))
      }, 300)
    }

    // Compulsory 1.5s loading delay
    const minDelay = new Promise((resolve) => setTimeout(resolve, 1500))

    try {
      // Client-side timeout: 17s (slightly above the server's 15s maxDuration
      // so the server has time to return its own error JSON before we
      // give up — the compound/web-search path can legitimately take 8-12s).
      const controller = new AbortController()
      const clientTimeout = setTimeout(() => controller.abort(), 17000)

      const [_, res] = await Promise.all([
        minDelay,
        fetch('/api/ask-ai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question,
            topicTitle: topic.title,
            topicSummary: summary || topic.summary || '',
            topicArticles: (topic.articles || []).map((a) => ({
              title: a.title,
              source: a.sourceName,
              leaning: a.leaning,
            })),
            debug: debugMode,
          }),
          signal: controller.signal,
        }),
      ])
      clearTimeout(clientTimeout)

      // Handle non-OK responses with a clear message instead of crashing
      if (!res.ok) {
        let errorMsg = 'The AI service is busy right now. Please try again.'
        try {
          const errData = await res.json()
          if (errData?.error) errorMsg = errData.error
        } catch {
          // Response wasn't JSON (probably Vercel's 504 HTML page)
          if (res.status === 504) {
            errorMsg = 'The AI took too long to respond. Please try a shorter question.'
          }
        }
        setMessages((m) => [...m, { role: 'assistant', content: errorMsg }])
        return
      }

      const data = await res.json()
      if (data.answer) {
        setMessages((m) => [...m, { role: 'assistant', content: data.answer, model: data.model }])
      } else {
        setMessages((m) => [...m, { role: 'assistant', content: data.error || 'Sorry, I could not answer that.', model: data.model }])
      }
    } catch (err) {
      // Distinguish abort (timeout) from real network errors
      const isAbort = err instanceof Error && err.name === 'AbortError'
      setMessages((m) => [
        ...m,
        {
          role: 'assistant',
          content: isAbort
            ? 'The AI is taking too long to respond. Please try a shorter or simpler question.'
            : 'Connection error. Please check your internet and try again.',
        },
      ])
    } finally {
      setLoading(false)
    }
  }

  // ── Render ──
  // PORTALED to document.body. The panel used to render inside the
  // topic detail's root motion.div, whose slide-up TRANSFORM makes every
  // `position: fixed` child anchor to that (scrolling) sheet instead of
  // the viewport — so the popup sat at the sheet's top and scrolled away
  // instead of sticking to the middle of the screen (the reported bug).
  // A portal puts it back in the real viewport. Centered dialog on all
  // screen sizes, sticking to the screen's middle while the article
  // scrolls behind it.
  if (typeof document === 'undefined') return null
  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/30 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-2xl border bg-background shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b p-4 pb-3">
            <MessageCircle className="h-4 w-4" />
            <span className="text-sm font-bold">Ask AI about this story</span>
            <button
              onClick={onClose}
              className="ml-auto text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
        </div>

        <div className="flex flex-1 flex-col overflow-hidden px-4 pt-4" style={{ minHeight: 0 }}>
          <div className="flex-1 space-y-3 overflow-y-auto pb-4" style={{ minHeight: 0 }}>
          {messages.length === 0 && (
            <>
              <div className="text-xs text-muted-foreground">
                Ask any question about this news story. The AI has access to
                the full article coverage and can search the web for context.
              </div>
              {/* Quick action chips — common questions users can tap instead of typing.
                  These are cached server-side (same question + topicId = same answer
                  fetched from Firebase), so they're instant + save AI costs. */}
              <div className="flex flex-wrap gap-2 pt-1">
                {[
                  { label: 'Explain to a beginner', icon: '🎓', question: 'Explain this story to a beginner in simple terms. What happened and why does it matter?' },
                  { label: 'Key arguments', icon: '⚖️', question: 'What are the key arguments from different sides about this story?' },
                  { label: 'Fact-check sources', icon: '🔍', question: 'Fact-check the claims in this story. Are the sources reliable? What might be missing?' },
                ].map((chip, chipIdx) => (
                  <motion.button
                    key={chip.label}
                    initial={{ opacity: 0, scale: 0.85, y: 6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={{
                      duration: 0.25,
                      delay: 0.08 + chipIdx * 0.06,
                      ease: [0.34, 1.56, 0.64, 1],
                    }}
                    onClick={() => {
                      setInput(chip.question)
                      // Send immediately
                      setTimeout(() => {
                        const question = chip.question
                        if (!question || loading) return
                        setInput('')
                        setMessages((m) => [...m, { role: 'user', content: question }])
                        setLoading(true)
                        const deviceId = getDeviceId()
                        if (deviceId) {
                          bumpEngagementForTopic(deviceId, topic.title, topic.summary || '', 'ai', { topicId: topic.topicId }).catch(() => {})
                          setTimeout(() => {
                            window.dispatchEvent(new CustomEvent('neutralwire:engagement-changed'))
                          }, 300)
                        }
                        const minDelay = new Promise((resolve) => setTimeout(resolve, 1500))
                        ;(async () => {
                          try {
                            const controller = new AbortController()
                            const clientTimeout = setTimeout(() => controller.abort(), 12000)
                            const [_, res] = await Promise.all([
                              minDelay,
                              fetch('/api/ask-ai', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  question,
                                  topicTitle: topic.title,
                                  topicSummary: summary || topic.summary || '',
                                  topicArticles: (topic.articles || []).map((a) => ({
                                    title: a.title,
                                    source: a.sourceName,
                                    leaning: a.leaning,
                                  })),
                                  debug: debugMode,
                                }),
                                signal: controller.signal,
                              }),
                            ])
                            clearTimeout(clientTimeout)
                            if (!res.ok) {
                              let errorMsg = 'The AI service is busy right now. Please try again.'
                              try {
                                const errData = await res.json()
                                if (errData?.error) errorMsg = errData.error
                              } catch {
                                if (res.status === 504) errorMsg = 'The AI took too long to respond. Please try a shorter question.'
                              }
                              setMessages((m) => [...m, { role: 'assistant', content: errorMsg }])
                              return
                            }
                            const data = await res.json()
                            if (data.answer) {
                              setMessages((m) => [...m, { role: 'assistant', content: data.answer, model: data.model }])
                            } else {
                              setMessages((m) => [...m, { role: 'assistant', content: data.error || 'Sorry, I could not answer that.', model: data.model }])
                            }
                          } catch (err) {
                            const isAbort = err instanceof Error && err.name === 'AbortError'
                            setMessages((m) => [
                              ...m,
                              {
                                role: 'assistant',
                                content: isAbort
                                  ? 'The AI is taking too long to respond. Please try a shorter or simpler question.'
                                  : 'Connection error. Please check your internet and try again.',
                              },
                            ])
                          } finally {
                            setLoading(false)
                          }
                        })()
                      }, 0)
                    }}
                    disabled={loading}
                    className="flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-3 py-1.5 text-xs font-medium hover:bg-muted hover:border-foreground/30 transition-all active:scale-95 disabled:opacity-50"
                  >
                    <span className="text-sm">{chip.icon}</span>
                    {chip.label}
                  </motion.button>
                ))}
              </div>
            </>
          )}
          {messages.map((msg, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{
                duration: 0.25,
                delay: Math.min(i * 0.02, 0.1),
                ease: [0.16, 1, 0.3, 1],
              }}
            >
              <div
                className={cn(
                  'rounded-lg p-3 text-sm',
                  msg.role === 'user'
                    ? 'bg-foreground text-background ml-auto max-w-[80%]'
                    : 'bg-muted max-w-[90%]',
                )}
              >
                {msg.content}
              </div>
              {debugMode && msg.model && msg.role === 'assistant' && (
                <div className="mt-1 ml-1 text-[10px] text-muted-foreground/60">
                  Model: {msg.model}
                </div>
              )}
            </motion.div>
          ))}
          {loading && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Searching and thinking...
            </div>
          )}
        </div>

        <div className="flex gap-2 pb-4" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 16px)' }}>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder="Ask about this story..."
            className="flex-1 rounded-full border bg-background px-4 py-2 text-sm outline-none focus:ring-1 focus:ring-ring"
            disabled={loading}
          />
          <Button
            size="sm"
            onClick={handleSend}
            disabled={loading || !input.trim()}
            className="rounded-full"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}

function SourceGroup({
  label,
  count,
  color,
  articles,
}: {
  label: string
  count: number
  color: string
  articles: TopicArticle['articles']
}) {
  // Only render time after mount — formatTime() is timezone-dependent and
  // would cause hydration mismatch (server uses UTC, client uses local TZ).
  const [mounted, setMounted] = React.useState(false)
  React.useEffect(() => setMounted(true), [])

  return (
    <div>
      <div className={cn('mb-1 flex items-center gap-2 text-xs font-semibold uppercase', color)}>
        {label}
        <span className="text-muted-foreground">({count})</span>
      </div>
      <p className="mb-2 text-[10px] leading-relaxed text-muted-foreground">
        Why this label: {label} = outlets with a {label.toLowerCase()} editorial
        lean (Media Bias/Fact Check).
      </p>
      <div className="space-y-2">
        {articles.map((a, i) => (
          <motion.a
            key={a.id}
            href={a.link}
            target="_blank"
            rel="noopener noreferrer"
            initial={{ opacity: 0, y: 8 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-20px' }}
            transition={{
              duration: 0.25,
              delay: Math.min(i * 0.04, 0.32),
              ease: 'easeOut',
            }}
            className="block rounded-lg border p-3 transition-colors hover:bg-muted/50"
          >
            <div className="line-clamp-2 text-sm font-medium leading-snug">
              {a.title}
            </div>
            <div className="mt-1.5 flex items-center gap-1 text-[10px] text-muted-foreground">
              <Globe className="h-2.5 w-2.5" />
              {/* Source name — clickable to show factuality rating popover.
                  Uses stopPropagation so clicking it doesn't open the article. */}
              <SourceNameWithRating sourceName={a.sourceName} sourceId={a.sourceId} />
              <span className="opacity-50">·</span>
              {a.country}
              <span className="opacity-50">·</span>
              {mounted ? formatTime(a.iso) : ""}
              <ExternalLink className="ml-auto h-2.5 w-2.5" />
            </div>
          </motion.a>
        ))}
      </div>
    </div>
  )
}

/**
 * Source name with a factuality rating popover.
 * Clicking the source name opens a small popover showing the MBFC
 * factuality score, ownership info, and a one-line explanation.
 * If the source isn't rated, shows "Unrated".
 *
 * Uses stopPropagation so the click doesn't trigger the parent <a> link.
 */
function SourceNameWithRating({
  sourceName,
  sourceId,
}: {
  sourceName: string
  sourceId: string
}) {
  const [open, setOpen] = React.useState(false)
  const popoverRef = React.useRef<HTMLDivElement | null>(null)

  // Close on outside click
  React.useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  // Look up the rating (client-side, from the static data file)
  const rating = React.useMemo(() => {
    // sourceId is the short name (e.g. "theguardian", "bbc")
    // sourceName is the display name (e.g. "The Guardian", "BBC")
    return getRating(sourceId) || getRating(sourceName)
  }, [sourceId, sourceName])

  return (
    <div ref={popoverRef} className="relative inline-block">
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setOpen((v) => !v)
        }}
        className="font-medium text-foreground/80 hover:text-foreground hover:underline cursor-pointer"
      >
        {sourceName}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.96 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            className="absolute bottom-full left-0 z-20 mb-2 w-64 rounded-lg border bg-popover p-3 shadow-lg"
          >
            <div className="mb-1.5 text-xs font-bold">{sourceName}</div>
            {rating ? (
              <>
                <div className="mb-1.5 flex items-center gap-1.5">
                  <span className="text-[10px] text-muted-foreground">Factuality:</span>
                  <span className={cn(
                    'rounded px-1.5 py-0.5 text-[10px] font-bold border',
                    // Inline color logic (avoids extra import)
                    rating.factuality === 'Very High' ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                    : rating.factuality === 'High' ? 'bg-green-500/15 text-green-600 dark:text-green-400 border-green-500/30'
                    : rating.factuality === 'Mostly Factual' ? 'bg-lime-500/15 text-lime-600 dark:text-lime-400 border-lime-500/30'
                    : rating.factuality === 'Mixed' ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
                    : rating.factuality === 'Low' ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30'
                    : 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30'
                  )}>
                    {rating.factuality}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {rating.explanation}
                </p>
                {rating.ownership && (
                  <p className="mt-1.5 text-[10px] text-muted-foreground">
                    <span className="font-medium">Ownership:</span> {rating.ownership}
                  </p>
                )}
                <p className="mt-1.5 text-[9px] text-muted-foreground/60">
                  Source: Media Bias/Fact Check
                </p>
              </>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                <span className="font-medium text-amber-600 dark:text-amber-400">Unrated</span>
                <br />
                No factuality data available for this source.
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ── Export / download button (free for everyone) ────────────────────────
// Saves the full story — title, neutral summary, bias split, every source
// with its leaning + link — as Markdown, plain text, JSON or PDF.
function ExportButton({ topicId }: { topicId: string }) {
  const [open, setOpen] = React.useState(false)

  return (
    <div className="relative flex-shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Export this story"
        className="flex items-center gap-1.5 rounded-full border border-amber-500/50 bg-amber-500/10 px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold text-amber-600 transition-opacity hover:opacity-90 dark:text-amber-400"
      >
        <Download className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Export</span>
      </button>
      {open ? (
        <>
          <button
            type="button"
            aria-label="Close export menu"
            className="fixed inset-0 z-10 cursor-default"
            onClick={() => setOpen(false)}
          />
          <div className="absolute right-0 top-full z-20 mt-1.5 w-44 overflow-hidden rounded-lg border bg-background shadow-lg">
            {(['pdf', 'md', 'txt', 'json'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => {
                  setOpen(false)
                  window.location.href = `/api/export/${encodeURIComponent(topicId)}?format=${f}`
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium hover:bg-muted/60"
              >
                {f === 'pdf' ? <FileText className="h-3.5 w-3.5 text-amber-500" /> : <Download className="h-3.5 w-3.5 text-muted-foreground" />}
                {f === 'pdf'
                  ? 'PDF (print-ready)'
                  : f === 'md'
                    ? 'Markdown (.md)'
                    : f === 'txt'
                      ? 'Plain text (.txt)'
                      : 'JSON (.json)'}
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  )
}
