import { trackRequest, beginTail, endTail } from '@/lib/usage-meter'
import { isBotRequest } from '@/lib/bot-gate'
import { NextRequest, NextResponse } from 'next/server'
import { after } from 'next/server'
import type { Category } from '@/lib/news-sources'
import { NEWS_SOURCES } from '@/lib/news-sources'
import { aggregateCategory, shortenLongTitles, type TopicArticle } from '@/lib/news-aggregator'
import { aggregateMyCountryViaGdelt } from '@/lib/gdelt-aggregator'
import {
  readCachedNews,
  refreshCategory,
  isStale,
  canRefresh,
  isVirtualCategory,
  CACHE_CONSTANTS,
} from '@/lib/news-cache'
import { firebaseRead } from '@/lib/firebase-server'
import {
  isSmartPersonalizationOn,
  readMergedProfile,
  rankStoriesForProfile,
  scoreStoryDelta,
} from '@/lib/interest-engine'
import { readCustomFeed, fillCustomTopic, customTopicCooldownRemaining, type CustomFeedPayload } from '@/lib/custom-topics'
import {
  detectCountryServer,
  sourcesForCountry,
  DEFAULT_COUNTRY,
} from '@/lib/country-detect'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const revalidate = 0
// Cap CPU time. Cache hits are <200ms. A cold aggregate (RSS/GDELT) takes
// 5-15s, and the background `after()` refresh on a stale cache needs the
// same. 30s covers both the cold path and the post-response refresh.
export const maxDuration = 30

// ── Global topic boost (notification Like button) ──────────────────
// When someone taps Like on a push notification, /api/notification/feedback
// writes topicBoost/<topicId> = { score, updatedAt }. Here we promote those
// stories a few positions in EVERY visitor's feed — the "push the article
// higher for everyone else a bit" half of the feature. The per-user half
// happens client-side (auto-pressed like → engagement boost).
//
// Mechanics: score 6 per like (max 24, 7-day expiry). A boosted topic's
// target index is (originalIndex - boost) — a STABLE, order-preserving
// demotion/promotion, so untouched topics keep the aggregator's careful
// ordering (local-boost, freshness, coverage). One read of the topicBoost
// node per request, memoized 60s per warm instance + served through the
// route's existing 5-min CDN cache — the boost propagates to all users
// within ~5 minutes of the like.
const TOPIC_BOOST_TTL_MS = 7 * 24 * 60 * 60 * 1000
let topicBoostMemo: { map: Record<string, number>; ts: number } | null = null
const TOPIC_BOOST_MEMO_MS = 60 * 1000

async function readTopicBoostMap(): Promise<Record<string, number>> {
  if (topicBoostMemo && Date.now() - topicBoostMemo.ts < TOPIC_BOOST_MEMO_MS) {
    return topicBoostMemo.map
  }
  const map: Record<string, number> = {}
  try {
    const raw = await firebaseRead<Record<string, { score?: number; updatedAt?: number }>>(
      'topicBoost',
    )
    const now = Date.now()
    if (raw) {
      for (const [topicId, entry] of Object.entries(raw)) {
        const score = typeof entry?.score === 'number' ? entry.score : 0
        const updatedAt = typeof entry?.updatedAt === 'number' ? entry.updatedAt : 0
        // Expired boosts (no new like in 7 days) silently drop out of the
        // ranking. The Firebase node is pruned by the like flow itself
        // (score resets on the next like after expiry) — no extra writes here.
        if (score > 0 && updatedAt && now - updatedAt < TOPIC_BOOST_TTL_MS) {
          map[topicId] = Math.min(24, score)
        }
      }
    }
  } catch {
    // Firebase unreachable — serve the unboosted feed (never block news).
  }
  topicBoostMemo = { map, ts: Date.now() }
  return map
}

/**
 * Promote notification-liked topics a few positions (stable) and tag them
 * with boostScore so the client's personalization sort can include the
 * same signal. Zero cost when no boosts exist (common case).
 */
function boostTopics(topics: TopicArticle[], boostMap: Record<string, number>): TopicArticle[] {
  if (!boostMap || Object.keys(boostMap).length === 0) return topics
  const scored = topics.map((t, i) => {
    const boost = boostMap[t.topicId] || 0
    return { topic: t, boost, target: i - boost }
  })
  if (!scored.some((s) => s.boost > 0)) return topics
  // Stable: Array.prototype.sort is stable in modern V8; ties keep order.
  scored.sort((a, b) => a.target - b.target)
  return scored.map((s) => (s.boost > 0 ? { ...s.topic, boostScore: s.boost } : s.topic))
}

// ── Interest Engine v2: server-side personalised ranking ──
// When the client passes ?personalize=<deviceId> (which it does while the
// smartPersonalization flag is ON), the SHARED country cache is re-ranked
// against the visitor's learned interest profile BEFORE limit slicing:
//
//   score = (N − i) × 2 + interestDelta × 1.5
//
// The position term preserves the site's editorial ranking (coverage,
// local-boost, freshness) as a base; the interest delta (bounded ±70) can
// lift a strong match from mid-list to the top — the Google-Discover
// feel — while a cold profile (eventCount < 3) changes nothing at all.
// A diversity pass demotes stories whose strongest bigram already
// appeared twice, so one event can't flood the feed.
//
// Responses that carry personal data are NEVER CDN-cached (private
// Cache-Control) — one visitor's ranking must never leak to another.
async function personalizeTopics(
  topics: TopicArticle[],
  personalizeId: string,
  accountId: string,
): Promise<{ topics: TopicArticle[]; personalized: boolean }> {
  if (!personalizeId) return { topics, personalized: false }
  try {
    if (!(await isSmartPersonalizationOn())) return { topics, personalized: false }
    const profile = await readMergedProfile(personalizeId, accountId || null)
    if (!profile || profile.eventCount < 3) return { topics, personalized: false }

    const now = Date.now()
    const N = topics.length
    // Position base preserves the editorial ranking; the interest delta
    // (bounded ±70, ×1.5) can lift a strong match from mid-list to the top.
    const positionBase = new Map<string, number>()
    topics.forEach((t, i) => positionBase.set(t.topicId, (N - i) * 2))
    const ranked = rankStoriesForProfile(topics, profile, (t) =>
      (positionBase.get(t.topicId) || 0) + scoreStoryDelta(t, profile, now).score * 1.5,
    )

    // Tag interesting stories (interestScore + matchedTerms) so the UI can
    // badge them and the interest stays explainable; then emit in ranked
    // order via a topicId → tagged-topic map.
    const tagged = new Map<string, TopicArticle>()
    for (const t of topics) {
      const d = scoreStoryDelta(t, profile, now)
      tagged.set(t.topicId, d.score !== 0 ? { ...t, interestScore: d.score, matchedTerms: d.matchedTerms } : t)
    }
    const reordered = ranked.map((r) => tagged.get(r.story.topicId) || r.story)
    return { topics: reordered, personalized: true }
  } catch {
    return { topics, personalized: false } // personalisation must never break news
  }
}

/**
 * Cache-first news endpoint.
 *
 * Behaviour:
 *   1. For virtual categories (`relevant`, `mycountry`), detect the visitor's
 *      country from request headers (server-side, ip-api.com).
 *   2. Read Firebase cache for the (category, country) pair.
 *   3. If fresh: return it (fast).
 *   4. If stale: return the stale cache INSTANTLY and refresh in the
 *      background via `after()` (Fluid Compute keeps the function alive
 *      until the refresh finishes — bounded by maxDuration).
 *   5. If missing: do a synchronous aggregate (one-time per country).
 *
 * Query params:
 *   - category: 'relevant' | 'mycountry' | 'top' | ... (default 'relevant')
 *   - country:  ISO 3166-1 alpha-2 code (overrides auto-detection)
 *   - limit, minCoverage, offset, slim
 */
async function GET$(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const rawCategory = sp.get('category') || 'relevant'

  // ── CUSTOM SUBTOPIC FEEDS (Premium) ──
  // category=custom:<topicId> — served from the customFeeds cache the
  // refresh cron maintains (GDELT + AI filter). Cache-first like every
  // other category; a missing feed does ONE synchronous first fill
  // (GDELT-only, no AI pass — speed first; the cron adds the AI polish).
  if (rawCategory.startsWith('custom:')) {
    return handleCustomTopic(
      rawCategory.slice('custom:'.length),
      limitFor(sp),
      minCoverageFor(sp),
      sp.get('slim') === '1',
      offsetFor(sp),
      Date.now(),
    )
  }

  const category = rawCategory as Category
  const limit = Math.min(40, Math.max(5, Number(sp.get('limit') || '24')))
  const minCoverage = Math.max(1, Math.min(8, Number(sp.get('minCoverage') || '1')))
  const slim = sp.get('slim') === '1' // strips articles array → ~80% smaller response
  const countryOverride = sp.get('country') || ''
  // Offset for infinite scroll — skip the first N topics and return the next N.
  // Default 0 (first page). The cache stores 40 topics; offset > 0 returns
  // from the archived/older set when available.
  const offset = Math.max(0, Number(sp.get('offset') || '0'))

  const t0 = Date.now()

  // ── bot-gate (Nov 17, 2026 CPU fix) ──
  // The meter proved the stale-room after() re-aggregation tail was the
  // #1 in-route CPU burner (474,178 cpuMs on Nov 16, 44% of the total;
  // 121 tails × ~1.9s CPU each) — and 1,955 of this route's 2,124 hits
  // were crawler bots. Bots now NEVER trigger the background refresh
  // (the 3-hour cron keeps rooms fresh anyway) and their responses carry
  // a long CDN TTL so the Vercel edge serves repeat crawls without
  // running the function at all. Bots still get the full cached payload —
  // Googlebot's render needs the feed JSON to index the home page.
  const botHit = isBotRequest(req)

  // Resolve the visitor's country for virtual categories.
  let country = countryOverride
  let countryName = ''
  if (isVirtualCategory(category)) {
    if (!country) {
      const detected = await detectCountryServer(req.headers)
      country = detected?.code || DEFAULT_COUNTRY.code
      countryName = detected?.name || DEFAULT_COUNTRY.name
    } else {
      countryName = country
    }
  }

  // For non-virtual categories we still pass an empty country — cachePath
  // ignores it.
  const countrySourceIds = isVirtualCategory(category)
    ? sourcesForCountry(country)
    : []

  // Virtual categories (relevant, mycountry) get MORE topics cached (60)
  // so infinite scroll has more to load — users were running out of news
  // when scrolling to the bottom. Non-virtual categories stay at 40.
  const cacheLimit = isVirtualCategory(category) ? 60 : 40

  // ── Aggregation backend selector ──
  // `mycountry` uses the GDELT Cloud API (aggregates ALL news outlets for
  // the visitor's country — thousands of local + national papers, no AI
  // filtering needed). All other categories use the RSS-based aggregator.
  const isMyCountry = category === 'mycountry'

  // ── Blindspots: special category ──
  // Not aggregated from RSS — instead, reads multiple cached categories
  // (top, world, politics, etc.), filters for topics where ≥80% of
  // coverage comes from ONE side (Left or Right), and returns those.
  // This shows stories the other side is NOT covering — "blindspots".
  const isBlindspots = category === 'blindspots'
  if (isBlindspots) {
    return handleBlindspots(req, limit, minCoverage, slim, offset, t0)
  }

  // ── Interest Engine v2 params ──
  // personalize=<deviceId> (+ acct=<accountId> when signed in): re-rank the
  // shared cache against the visitor's learned profile. Only sent by the
  // client while the smartPersonalization flag is ON — the /debug revert.
  const personalizeId = (sp.get('personalize') || '').trim().slice(0, 64)
  const personalizeAcct = (sp.get('acct') || '').trim().slice(0, 64)

  const aggregate = async (): Promise<{
    topics: TopicArticle[]
    sourceCount: number
    articleCount: number
  }> => {
    if (isMyCountry) {
      // GDELT backend for My Country — comprehensive country-specific news
      const gdeltResult = await aggregateMyCountryViaGdelt(country, cacheLimit)
      // Shorten long titles (>140 chars) via AI in the background
      await shortenLongTitles(gdeltResult.topics)
      return gdeltResult
    }
    // RSS backend for all other categories
    const rssResult = await aggregateCategory(category, {
      limit: cacheLimit,
      minCoverage: 1,
      countrySourceIds,
      countryCode: country,
    })
    return rssResult
  }

  // 1. Try cache first.
  let cached = await readCachedNews(category, country)

  // 2. If no cache at all → do one synchronous aggregate.
  if (!cached) {
    // BOT GATE (Nov 17, 2026 CPU fix — the <6 min/day push): an uncached
    // room + a crawler = a full 12-20s synchronous RSS/GDELT aggregation
    // for a visitor who will never read it. The 3h cron keeps the
    // sitemap-listed rooms cached anyway; any room a bot can find in
    // this state is one no user has opened either, so skipping costs
    // nothing. (The client call sites are the same try/catch-wrapped
    // fetches the /api/refresh bot gate already protects.)
    if (botHit) {
      return new NextResponse(null, {
        status: 204,
        headers: { 'x-nw-bot-gate': '1', 'Cache-Control': 'no-store' },
      })
    }
    try {
      const agg = await aggregate()
      const payload = {
        updatedAt: Date.now(),
        sourceCount: agg.sourceCount,
        articleCount: agg.articleCount,
        topics: agg.topics,
      }
      void refreshCategory(category, country, async () => Promise.resolve(agg))
      // Apply the global topic boost (notification likes) to the fresh list.
      const boostMap = await readTopicBoostMap()
      const boostedTopics = boostTopics(payload.topics, boostMap)
      // Interest Engine v2: personalised re-rank of the fresh list (no-op
      // without ?personalize=… / cold profile / flag off).
      const personalized = await personalizeTopics(boostedTopics, personalizeId, personalizeAcct)
      const freshResponse = NextResponse.json({
        category,
        country,
        countryName,
        topics: applyFilters(personalized.topics, limit, minCoverage, offset, slim),
        cached: false,
        fresh: true,
        sourceCount: payload.sourceCount,
        articleCount: payload.articleCount,
        fetchedAt: new Date(payload.updatedAt).toISOString(),
        ms: Date.now() - t0,
        personalized: personalized.personalized,
      })
      // CDN-cache the fresh aggregate too — repeated hits (bots, SW,
      // multiple users on the same new category) skip the function — but
      // NEVER when the response is personalised (per-visitor ranking
      // must not sit on a shared edge cache).
      freshResponse.headers.set(
        'Cache-Control',
        personalized.personalized
          ? 'private, max-age=30'
          : 'public, s-maxage=3600, stale-while-revalidate=86400',
      )
      return freshResponse
    } catch (err) {
      return NextResponse.json(
        { error: 'Failed to fetch news', detail: String(err) },
        { status: 500 },
      )
    }
  }

  // 3. Cache exists.
  // Apply the global topic boost (notification likes) — attach boostScore
  // + promote a few positions BEFORE offset/limit slicing so deep pages
  // see the same promoted ordering as page one.
  const boostMap = await readTopicBoostMap()
  const boostedCached = boostTopics(cached.topics, boostMap)
  // Interest Engine v2: personalised re-rank of the shared cache (no-op
  // without ?personalize=… / cold profile / flag off).
  const personalizedCached = await personalizeTopics(boostedCached, personalizeId, personalizeAcct)
  const truncated = applyFilters(personalizedCached.topics, limit, minCoverage, offset, slim)

  // 4. Refresh if stale — IN THE BACKGROUND, never blocking the response.
  //
  // CRITICAL FIX (the "20-second loading animation" bug): this route used
  // to run a SYNCHRONOUS refresh when the cache was stale on first-page
  // requests (offset=0). Every visitor then sat through the full RSS fetch
  // (12s) + AI title shortening + image validation — 12-20s of skeletons
  // on the homepage and every subtopic section.
  //
  // Now the (slightly old) cached news is returned INSTANTLY and the
  // refresh runs AFTER the response via `after()` (the same mechanism
  // /api/refresh already uses for archiving + summaries). With Fluid
  // Compute the function stays alive until the pending work settles
  // (bounded by maxDuration), so the Firebase cache really is updated.
  // Freshness for the CURRENT visitor is restored by the client's silent
  // /api/refresh call a few seconds later (see the auto-refresh effect in
  // page-client.tsx) — and the next request serves the fresh cache.
  //
  // `canRefresh` rate-limits (3 min per category per instance) so a burst
  // of visitors on a stale category triggers at most one background
  // refresh per instance, and REFRESH_IN_FLIGHT dedups concurrent ones.
  const stale = isStale(cached, category)
  let backgroundRefresh = false
  if (stale && !botHit && canRefresh(category, country)) {
    backgroundRefresh = true
    // usage-meter: the 30-min-TTL background re-aggregation tail — the
    // on-demand burner that runs whenever a visitor views a stale room.
    beginTail('api/news')
    after(async () => {
      try {
        await refreshCategory(category, country, async () => aggregate())
      } catch (err) {
        console.warn(`[api/news] background refresh ${category}/${country} failed:`, err)
      } finally {
        endTail('api/news')
      }
    })
  }

  // Add CDN cache headers so repeated requests (bots, SW, multiple users)
  // are served from the Vercel CDN edge cache WITHOUT running the function.
  // s-maxage=300 (5 min CDN cache), stale-while-revalidate=600 (serve
  // stale for up to 10 min while revalidating). This cuts function CPU
  // dramatically — most requests never hit the function.
  const response = NextResponse.json({
    category,
    country,
    countryName,
    topics: truncated,
    cached: true,
    fresh: !stale,
    // True when a background `after()` refresh was just kicked off — tells
    // the client (and us, when debugging) that fresher data is coming.
    refreshing: backgroundRefresh,
    sourceCount: cached.sourceCount ?? NEWS_SOURCES.length,
    articleCount: cached.articleCount ?? truncated.length,
    fetchedAt: new Date(cached.updatedAt).toISOString(),
    staleMs: stale ? Date.now() - cached.updatedAt : 0,
    cacheTtlMs: CACHE_CONSTANTS.STALE_MS,
    ms: Date.now() - t0,
    personalized: personalizedCached.personalized,
  })
  // Personalised responses are browser-private (never edge-cached);
  // shared responses keep the 5-min CDN cache that keeps CPU near zero.
  // BOTS get a much longer edge TTL (30 min + 24h SWR): crawl traffic
  // repeats the same URLs for hours and the payload for a given URL is
  // identical regardless of who asks, so edge-serving their repeats is
  // free function-CPU-wise. (A user hitting a URL a bot just warmed sees
  // data ≤30 min old — within the room's own 30-min TTL anyway.)
  response.headers.set(
    'Cache-Control',
    personalizedCached.personalized
      ? 'private, max-age=30'
      : botHit
        ? 'public, s-maxage=3600, stale-while-revalidate=86400'
        : 'public, s-maxage=3600, stale-while-revalidate=86400',
  )
  return response
}

/** Small param helpers for the custom-topic early return (kept tiny so
 *  the main path's inline reads stay unchanged). */
function limitFor(sp: URLSearchParams): number {
  return Math.min(40, Math.max(5, Number(sp.get('limit') || '24')))
}
function minCoverageFor(sp: URLSearchParams): number {
  return Math.max(1, Math.min(8, Number(sp.get('minCoverage') || '1')))
}
function offsetFor(sp: URLSearchParams): number {
  return Math.max(0, Number(sp.get('offset') || '0'))
}

/**
 * Custom subtopic feed handler — cache-first, one time-boxed synchronous
 * fill on miss. Same response shape as the main categories so the client
 * feed code, skeletons and infinite scroll all work unchanged.
 *
 * LATENCY KPI (user spec): the initial feed load for a newly added
 * subtopic must stay UNDER 10 SECONDS end-to-end. Three layers make that
 * a structural guarantee rather than a hope:
 *   1. Subscribe-time warm fill — the feed is usually cached BEFORE the
 *      chip is ever tapped (this path then answers in <300ms).
 *   2. Google News RSS first — the sync fill's primary source answers in
 *      ~1s and alone carries a full feed for ANY topic; the heavy GDELT
 *      ladder only joins synchronously when Google News fails/thins.
 *   3. Hard deadline race — whatever the fill is doing, the RESPONSE
 *      leaves at ~9.4s; the fill itself keeps running post-response via
 *      after() (Fluid Compute holds the invocation, bounded by
 *      maxDuration) and writes the cache, so the client's retry ("Try
 *      now") or the auto-refresh lands the warm feed.
 *
 * THE POLISH PASS: when the sync fill lands from the fast path, after()
 * schedules ONE background re-fill (full source ladder + AI filter +
 * image pass) so the cached feed gains photos, real publisher URLs and
 * broader coverage a minute after first serve — progressive enrichment,
 * never a delay on the visitor's first paint.
 *
 * THE HONEST-STATE FIX (the "stuck on Gathering forever" bug): the old
 * code reported `pending: true` for BOTH "fill still running" and "fill
 * completed with nothing" — a rate-limited/throttled GDELT fill looped
 * the client's auto-retry forever with a misleading "gathering" card.
 * Now the response distinguishes the two:
 *   • pending: true — the fill is GENUINELY still running (deadline hit);
 *     auto-retry makes sense, the cache will land.
 *   • failed: true (+ retryInMs) — the fill finished and found nothing, or
 *     the topic is in its failure cooldown (fillCustomTopic). The client
 *     stops auto-retrying and shows the manual "Try now" card instead.
 * Both states ship Cache-Control no-store so a retry genuinely re-runs.
 */
const CUSTOM_FILL_BUDGET_MS = 9400

async function handleCustomTopic(
  topicId: string,
  limit: number,
  minCoverage: number,
  slim: boolean,
  offset: number,
  t0: number,
) {
  let feed = await readCustomFeed(topicId)
  let filledNow = false
  let fillStillRunning: Promise<CustomFeedPayload | null> | null = null
  let fillFailed = false
  let retryInMs: number | undefined

  if (!feed || !Array.isArray(feed.topics) || feed.topics.length === 0) {
    // Cooldown check FIRST: a fill that recently ended with nothing parks
    // the topic for 90s (custom-topics.ts). Answering "failed" here —
    // without touching GDELT — is what breaks the client retry storm.
    const cooldownLeft = customTopicCooldownRemaining(topicId)
    if (cooldownLeft > 0) {
      filledNow = true
      fillFailed = true
      retryInMs = cooldownLeft
    } else {
      // One time-boxed first fill (GDELT-only; the cron's AI pass refines
      // it), single-flight + cooldown-guarded in fillCustomTopic.
      let fillDone = false
      const fill = fillCustomTopic(topicId, { aiFilter: false, mode: 'sync' }).then(
        (r) => {
          fillDone = true
          return r
        },
      )
      // Hard deadline: the response ALWAYS leaves under the 10s KPI; a
      // slow fill keeps going post-response and lands in the cache.
      let deadline: ReturnType<typeof setTimeout> | undefined
      const timedOut = new Promise<null>((resolve) => {
        deadline = setTimeout(() => resolve(null), CUSTOM_FILL_BUDGET_MS)
      })
      const raced = await Promise.race([fill, timedOut])
      if (deadline) clearTimeout(deadline)
      filledNow = true
      if (raced) {
        feed = raced
      } else if (fillDone) {
        // The fill SETTLED with nothing — a genuine failure (GDELT
        // throttled/rejected us), not a still-running fetch.
        fillFailed = true
        retryInMs = customTopicCooldownRemaining(topicId)
      } else {
        // Budget exhausted mid-fill: answer now with pending:true and
        // let the fill finish in the background (it writes the cache
        // itself on success — the client's retry then serves it warm).
        fillStillRunning = fill
        feed = null
      }
    }
  }

  if (fillStillRunning) {
    beginTail('api/news')
    after(async () => {
      try {
        await fillStillRunning
      } catch {}
      finally {
        endTail('api/news')
      }
    })
  } else if (feed && filledNow) {
    // The sync fill landed (usually the Google News fast path, ~1-2s) —
    // schedule ONE background polish re-fill: full source ladder (pool
    // thumbnails + real publisher URLs), AI relevance filter, image pass.
    // The cache swap is invisible to the visitor; their next feed refresh
    // shows the enriched version. Bounded by maxDuration via after().
    beginTail('api/news')
    after(async () => {
      try {
        await fillCustomTopic(topicId, { aiFilter: true, mode: 'background', budgetMs: 18000 })
      } catch {}
      finally {
        endTail('api/news')
      }
    })
  }

  const topics = (feed?.topics || [])
    .filter((t) => t.coverage >= minCoverage)
    .slice(offset, offset + limit)
    .map((t) => (slim ? { ...t, articles: [] } : t))

  // pending ONLY while a fill is genuinely still running; failed is the
  // honest completed-empty state (cooldown or settled-null).
  const pending = fillStillRunning !== null && topics.length === 0

  const res = NextResponse.json({
    category: `custom:${topicId}`,
    country: '',
    countryName: '',
    topics,
    cached: !filledNow,
    pending,
    failed: fillFailed && topics.length === 0,
    retryInMs: fillFailed && topics.length === 0 ? retryInMs || 90_000 : undefined,
    fresh: true,
    refreshing: false,
    sourceCount: feed?.sourceCount ?? 0,
    articleCount: feed?.articleCount ?? topics.length,
    fetchedAt: feed?.updatedAt ? new Date(feed.updatedAt).toISOString() : new Date().toISOString(),
    ms: Date.now() - t0,
  })
  res.headers.set(
    'Cache-Control',
    pending || (fillFailed && topics.length === 0)
      ? 'no-store' // never CDN-cache an unfinished or failed fill — retries must re-run it
      : 'public, s-maxage=3600, stale-while-revalidate=86400',
  )
  return res
}

function applyFilters(
  topics: TopicArticle[],
  limit: number,
  minCoverage: number,
  offset: number = 0,
  slim: boolean = false,
): TopicArticle[] {
  // NOTE: Do NOT re-sort here. The topics are already sorted by the
  // aggregator (with local-boost for the `relevant` category). Re-sorting
  // by coverage would destroy the local-news prioritisation.
  const result = topics
    .filter((t) => t.coverage >= minCoverage)
    .slice(offset, offset + limit)
  // When slim=true, strip the articles array from each topic. This reduces
  // the response size by ~80% (articles contain titles, links, descriptions
  // for every source). Articles are only needed when the user clicks
  // "View sources" or opens the detail view — fetched separately via
  // /api/topic/[id].
  if (slim) {
    return result.map((t) => ({ ...t, articles: [] }))
  }
  return result
}

/**
 * Blindspots handler.
 *
 * Reads multiple cached categories (top, world, politics, business,
 * technology, science, health), merges all topics, then filters for
 * stories where ≥80% of coverage comes from ONE side (Left or Right).
 *
 * A "blindspot" is a story that one side of the political spectrum is
 * covering heavily while the other side is mostly ignoring it. This helps
 * users see what they might be missing based on their usual sources.
 *
 * For each blindspot topic, we add a `blindspotSide` field ('left' or
 * 'right') and `blindspotPct` (the percentage of coverage from that side)
 * so the UI can show a badge like "Only 8% Right" or "Only 12% Left".
 *
 * No RSS/GDELT aggregation is done — this purely filters existing cached
 * data, so it's fast and adds zero CPU cost.
 */
async function handleBlindspots(
  req: NextRequest,
  limit: number,
  minCoverage: number,
  slim: boolean,
  offset: number,
  t0: number,
) {
  // Read ALL cached categories in parallel. Each category is tracked so
  // we know which section a blindspot topic belongs to.
  const catsToCheck: Category[] = [
    'top', 'world', 'politics', 'business', 'technology', 'science', 'health', 'sports',
  ]
  // Also check virtual categories for common countries.
  const virtualCats: Array<{ cat: Category; country: string }> = [
    { cat: 'relevant', country: 'GB' },
    { cat: 'relevant', country: 'US' },
    { cat: 'relevant', country: 'IN' },
    { cat: 'mycountry', country: 'GB' },
    { cat: 'mycountry', country: 'US' },
    { cat: 'mycountry', country: 'IN' },
  ]

  // Fetch all cached categories. Each result is tagged with its source
  // category so we can group blindspots by section in the UI.
  const allCached: Array<{ cat: Category; topics: TopicArticle[] }> = []
  const rssResults = await Promise.all(
    catsToCheck.map(async (cat) => {
      const cached = await readCachedNews(cat, '').catch(() => null)
      return { cat, topics: cached?.topics || [] }
    }),
  )
  allCached.push(...rssResults)

  const virtualResults = await Promise.all(
    virtualCats.map(async ({ cat, country }) => {
      const cached = await readCachedNews(cat, country).catch(() => null)
      // Map virtual categories to their display category (relevant → top,
      // mycountry → world as a fallback section, but we'll use 'mycountry'
      // as its own section label)
      return { cat, topics: cached?.topics || [] }
    }),
  )
  // For virtual categories, only add topics not already seen (they overlap
  // heavily with the RSS categories). Tag them with their virtual cat name.
  allCached.push(...virtualResults)

  // Build a map: topicId → source categories (a topic can appear in
  // multiple category caches). We'll assign each topic to its FIRST
  // (most relevant) category for sectioning.
  const topicToCategory = new Map<string, Category>()
  const seenTopicIds = new Set<string>()
  const seenTitles = new Set<string>()
  const allTopics: TopicArticle[] = []

  // Process in priority order: RSS categories first (top, world, politics,
  // etc.), then virtual (relevant, mycountry). This ensures a topic is
  // assigned to its most specific category.
  for (const { cat, topics } of allCached) {
    for (const t of topics) {
      if (seenTopicIds.has(t.topicId)) continue
      const normTitle = t.title.toLowerCase().replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim()
      if (normTitle && seenTitles.has(normTitle)) continue
      seenTopicIds.add(t.topicId)
      if (normTitle) seenTitles.add(normTitle)
      allTopics.push(t)
      topicToCategory.set(t.topicId, cat)
    }
  }

  // Filter for blindspots: ≥80% of coverage from one side
  const BLINDSPOT_THRESHOLD = 0.8
  const MIN_TOTAL = 2
  const blindspots = allTopics
    .map((t) => {
      const total = t.leanLeft + t.leanCenter + t.leanRight
      const leftPct = total > 0 ? t.leanLeft / total : 0
      const rightPct = total > 0 ? t.leanRight / total : 0
      let side: 'left' | 'right' | null = null
      let pct = 0
      if (leftPct >= BLINDSPOT_THRESHOLD) {
        side = 'left'
        pct = Math.round(rightPct * 100)
      } else if (rightPct >= BLINDSPOT_THRESHOLD) {
        side = 'right'
        pct = Math.round(leftPct * 100)
      }
      return { topic: t, side, pct, total }
    })
    .filter((entry) => entry.side !== null && entry.total >= MIN_TOTAL)
    .sort((a, b) => {
      if (a.pct !== b.pct) return a.pct - b.pct
      return b.topic.coverage - a.topic.coverage
    })

  // Group blindspots by their source category for sectioned display.
  // Each category gets up to 7 topics (1 hero + 6 mini cards).
  const MAX_PER_SECTION = 7
  const sections: Record<string, TopicArticle[]> = {}
  for (const entry of blindspots) {
    const cat = topicToCategory.get(entry.topic.topicId) || 'top'
    const sectionKey = cat
    if (!sections[sectionKey]) sections[sectionKey] = []
    if (sections[sectionKey].length >= MAX_PER_SECTION) continue
    sections[sectionKey].push({
      ...entry.topic,
      blindspotSide: entry.side ?? undefined,
      blindspotPct: entry.pct,
      articles: slim ? [] : entry.topic.articles,
    })
  }

  // Also build a flat list (for backward compat / infinite scroll)
  const result = blindspots
    .slice(offset, offset + limit)
    .map((entry) => ({
      ...entry.topic,
      blindspotSide: entry.side ?? undefined,
      blindspotPct: entry.pct,
      articles: slim ? [] : entry.topic.articles,
    }))

  // ── Blindspots response ──
  // CRITICAL PERF: this handler reads 14 Firebase nodes (8 RSS categories
  // + 6 virtual country caches). Without a CDN header, EVERY blindspots
  // request ran the function + all 14 reads. With s-maxage=300, the CDN
  // serves repeat requests and the function (and Firebase) is skipped.
  const blindspotResponse = NextResponse.json({
    category: 'blindspots',
    country: '',
    countryName: '',
    topics: result,
    // Sections: { world: [...], politics: [...], business: [...], ... }
    // Each section has up to 7 blindspot topics. The client uses this to
    // render a SectionedFeed-style layout with per-category sections.
    sections,
    cached: true,
    fresh: true,
    sourceCount: new Set(allTopics.map((t) => t.articles?.[0]?.sourceId)).size,
    articleCount: allTopics.length,
    fetchedAt: new Date().toISOString(),
    ms: Date.now() - t0,
  })
  blindspotResponse.headers.set(
    'Cache-Control',
    'public, s-maxage=3600, stale-while-revalidate=86400',
  )
  return blindspotResponse
}

// ── usage-meter (Nov 16, 2026 emergency CPU attribution) ──
export const GET = trackRequest(
  'api/news',
  GET$,
)
