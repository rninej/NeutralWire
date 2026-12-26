import { trackRequest, beginTail, endTail } from '@/lib/usage-meter'
import { botGate, isBotRequest } from '@/lib/bot-gate'
import { NextRequest, NextResponse } from 'next/server'
import { after } from 'next/server'
import type { Category } from '@/lib/news-sources'
import { aggregateCategory, shortenLongTitles, type TopicArticle } from '@/lib/news-aggregator'
import { aggregateMyCountryViaGdelt } from '@/lib/gdelt-aggregator'
import {
  readCachedNews,
  refreshCategory,
  canRefresh,
  isStale,
  isVirtualCategory,
} from '@/lib/news-cache'
import {
  detectCountryServer,
  sourcesForCountry,
  DEFAULT_COUNTRY,
} from '@/lib/country-detect'
import { firebaseRead, firebaseWrite } from '@/lib/firebase-server'
import { verifyAdminPassword } from '@/lib/admin-auth'
import { trimTopicForArchive, snapshotArchived, markSnapshotArchived } from '@/lib/topic-archive'
import {
  readCustomFeed,
  fillCustomTopic,
  customTopicCooldownRemaining,
} from '@/lib/custom-topics'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const revalidate = 0
export const maxDuration = 40

const CRON_SECRET = '965977e5d9adca4f90aa6f23b6f95371964ed8793bc735cd'
// Raised 25 → 40s (Nov 17, 2026): cold instances have no rate-limit memory,
// so a real user's first /api/refresh after a scale-to-zero re-aggregates
// synchronously — RSS fetch + parse + cluster of up to 2,000 articles ran
// 21-34s and a 25s cap FUNCTION_INVOCATION_TIMEOUT'd the exact work the
// route exists to do: the full aggregation's CPU was burned and the cache
// write DISCARDED (the worst possible waste). 40s lets it finish and
// warm the room for every later visitor + the tail stages.

/**
 * Force a refresh of a single category.
 *
 * For virtual categories, the visitor's country is auto-detected server-side
 * (or overridden via ?country=XX).
 */
async function GET$(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const category = (sp.get('category') || 'relevant') as Category
  const limit = Math.min(40, Math.max(5, Number(sp.get('limit') || '24')))
  const minCoverage = Math.max(1, Math.min(8, Number(sp.get('minCoverage') || '1')))
  const force = sp.get('force') === '1'
  const countryOverride = sp.get('country') || ''
  // Dec 26, 2026 CPU fix: normal visitor requests are cache-read only.
  // Only the cron secret, Vercel cron header, or the admin password may
  // trigger aggregation.
  const secret = sp.get('secret') || ''
  const password = sp.get('password') || ''
  const privileged =
    secret === CRON_SECRET ||
    req.headers.get('x-vercel-cron') === '1' ||
    (!!password && verifyAdminPassword(password))

  // ── CUSTOM SUBTOPIC FEEDS (custom:<topicId>) ──
  // THE WIPE BUG (user-reported "loads for a second, then glitches to
  // 'No topics found'"): this route used to treat custom:<id> like an
  // ordinary category — aggregateCategory ran with a bogus category
  // name, returned an EMPTY topic list, wrote a garbage
  // newsCache/custom:<id> room (two are still live in Firebase from
  // before this fix), and the client's stale-feed heal (which calls
  // /api/refresh 3s after showing a >10-min-old feed) SWAPPED that
  // empty list into the visible feed. Serving the real custom feed
  // here + refilling in the background makes the heal do its actual
  // job for subtopics: fresh content, no wipe.
  if (typeof category === 'string' && category.startsWith('custom:')) {
    const topicId = category.slice('custom:'.length).replace(/[^a-z0-9-]/gi, '').slice(0, 60)
    if (!topicId) {
      return NextResponse.json({ error: 'Bad custom topic' }, { status: 400 })
    }
    const feed = await readCustomFeed(topicId).catch(() => null)
    const ageMs = feed?.updatedAt ? Date.now() - feed.updatedAt : Infinity
    const stale = ageMs > 10 * 60 * 1000
    // Refill in the background when stale AND not cooling down from a
    // recent failed fill (the cooldown is the anti-thundering-herd guard
    // from custom-topics.ts — /api/refresh must not become a way around
    // it). Budget 18s: images + full source ladder, same as the news
    // route's after() polish pass.
    if (privileged && stale && customTopicCooldownRemaining(topicId) === 0) {
      beginTail('api/refresh')
      after(async () => {
        try {
          await fillCustomTopic(topicId, {
            aiFilter: true,
            mode: 'background',
            budgetMs: 18000,
          })
        } catch {}
        finally {
          endTail('api/refresh')
        }
      })
    }
    const topics = (feed?.topics || [])
      .filter((t) => t.coverage >= minCoverage)
      .slice(0, limit)
      .map((t) => ({ ...t, articles: [] })) // slim, like every other path
    return NextResponse.json({
      category,
      country: '',
      countryName: '',
      topics,
      cached: true,
      fresh: !stale,
      sourceCount: feed?.sourceCount ?? 0,
      articleCount: feed?.articleCount ?? topics.length,
      fetchedAt: feed?.updatedAt ? new Date(feed.updatedAt).toISOString() : null,
    })
  }

  // Resolve country for virtual categories.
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

  const countrySourceIds = isVirtualCategory(category)
    ? sourcesForCountry(country)
    : []

  const cacheLimit = isVirtualCategory(category) ? 60 : 40
  const isMyCountry = category === 'mycountry'
  const aggregate = async (c: Category) => {
    if (isMyCountry) {
      const gdeltResult = await aggregateMyCountryViaGdelt(country, cacheLimit)
      await shortenLongTitles(gdeltResult.topics)
      return gdeltResult
    }
    return aggregateCategory(c, {
      limit: cacheLimit,
      minCoverage: 1,
      countrySourceIds,
      countryCode: country,
    })
  }

  // ── CACHE-FIRST (Dec 2026 CPU fix) ──
  // The client's stale-feed heal fires this route whenever its payload is
  // >10 min old. This route used to ignore the cache and run a FULL
  // synchronous RSS/GDELT re-aggregation (~7-10s CPU) on every call — the
  // live meter showed 19 calls / 140k cpuMs in one day and the same room
  // (`health`) re-aggregated every ~12 minutes. Now:
  //   - fresh cache (within the 60-min TTL) → return it instantly, no work;
  //   - stale cache → return it instantly and refresh in after() (one room,
  //     single-flight across instances via the news-cache claim);
  //   - no cache (or ?force=1) → the original synchronous aggregate.
  // Users see the same fresh feed; the heavy work runs at most once per room
  // per TTL instead of once per visitor.
  const cached = await readCachedNews(category, country)
  const stale = isStale(cached, category)
  if (!cached && !privileged) {
    // Visitor request with no cached room: cheap empty payload, no aggregation.
    return NextResponse.json({
      category,
      country,
      countryName,
      topics: [],
      cached: false,
      fresh: false,
      refreshing: false,
      sourceCount: 0,
      articleCount: 0,
      fetchedAt: new Date().toISOString(),
    })
  }
  if (cached && (!force || !privileged)) {
    let backgroundRefresh = false
    if (privileged && stale && !isBotRequest(req) && canRefresh(category, country)) {
      backgroundRefresh = true
      beginTail('api/refresh')
      after(async () => {
        try {
          await refreshCategory(category, country, aggregate)
        } catch (err) {
          console.warn(`[refresh] background refresh ${category}/${country} failed:`, err)
        } finally {
          endTail('api/refresh')
        }
      })
    }
    return NextResponse.json({
      category,
      country,
      countryName,
      topics: (cached.topics || [])
        .filter((t) => t.coverage >= minCoverage)
        .slice(0, limit),
      cached: true,
      fresh: !stale,
      refreshing: backgroundRefresh,
      sourceCount: cached.sourceCount ?? 0,
      articleCount: cached.articleCount ?? 0,
      fetchedAt: new Date(cached.updatedAt).toISOString(),
    })
  }

  const t0 = Date.now()
  try {
    const fresh = await refreshCategory(category, country, aggregate)
    if (!fresh) {
      return NextResponse.json(
        { error: 'Refresh failed', detail: 'aggregate returned null' },
        { status: 500 },
      )
    }

    // ── BACKGROUND 1: Archive NEW topics so old links always open ──
    // Topics from the refresh are archived to Firebase so that when a
    // user opens an old shared link (/?topic=xxx), /api/topic/[id] can
    // always find it — even weeks later when the live cache has rotated.
    //
    // EMERGENCY FIX 1: previously read the ENTIRE archive node to check
    // which topicIds already exist (17MB+ per refresh).
    // EMERGENCY FIX 2 (Sep 2026): the shallow key listing used next was
    // still ~313KB of downloads per refresh (15MB/day at 48 runs/day).
    // Now: per-instance snapshot markers (topic-archive.ts) skip repeat
    // work entirely, and archive PUTs are idempotent + trimmed (12
    // articles, 300-char descriptions) — cost is upload-only, never the
    // download quota. A cold instance re-writes a snapshot at most once.
    beginTail('api/refresh')
    after(async () => {
      try {
        const room = `${category}${country && (category === 'relevant' || category === 'mycountry') ? `__${country.toUpperCase()}` : ''}`
        const snapshotAt = fresh.updatedAt

        if (snapshotArchived(room, snapshotAt)) {
          console.log(`[refresh] ${room}: snapshot already archived by this instance`)
          return
        }

        const toArchive = fresh.topics.filter((t) => t?.topicId)
        console.log(`[refresh] Archiving ${toArchive.length} topics (${room})...`)
        const batchSize = 8
        for (let i = 0; i < toArchive.length; i += batchSize) {
          const batch = toArchive.slice(i, i + batchSize)
          await Promise.allSettled(
            batch.map((topic) =>
              firebaseWrite(`archive/${topic.topicId}`, {
                ...trimTopicForArchive(topic),
                archivedAt: Date.now(),
              }),
            ),
          )
        }
        markSnapshotArchived(room, snapshotAt)
        console.log(`[refresh] Archived ${toArchive.length} topics`)
      } catch (err) {
        console.warn('[refresh] Background archiving failed:', err)
      } finally {
        endTail('api/refresh')
      }
    })

    // ── BACKGROUND 2: Pre-generate AI summaries for the top topics ──
    // The user doesn't wait for this — it runs after the response is sent.
    // When they open a topic detail later, the summary is already cached in
    // Firebase and loads instantly.
    //
    // Strategy: for each of the top N topics, check if a summary already
    // exists in Firebase. If not, fire a POST to /api/summary (which calls
    // the AI chain). We only pre-generate for topics that DON'T already have
    // a cached summary.
    //
    // ── CPU BUDGET: reduced from 8 to 3 topics ──
    // Vercel Hobby has a 4hr/month Fluid Compute CPU limit. Pre-generating
    // 8 summaries per refresh call (which happens on every stale category
    // visit) was burning too much CPU. 3 is enough for the top stories;
    // the rest generate on-demand when the user opens them.
    const topTopics = fresh.topics.slice(0, 3)
    beginTail('api/refresh')
    after(async () => {
      const origin = req.nextUrl.origin
      try {
        const toGenerate: TopicArticle[] = []
        for (const topic of topTopics) {
          const existing = await firebaseRead<unknown>(`summaries/${topic.topicId}`)
          if (!existing) toGenerate.push(topic)
        }

        if (toGenerate.length === 0) {
          console.log(`[refresh] All ${topTopics.length} top topics already have summaries`)
          return
        }

        console.log(`[refresh] Pre-generating ${toGenerate.length} summaries in background...`)

        // Batch of 2 (was 4) to reduce peak CPU usage.
        const batchSize = 2
        for (let i = 0; i < toGenerate.length; i += batchSize) {
          const batch = toGenerate.slice(i, i + batchSize)
          await Promise.allSettled(
            batch.map(async (topic) => {
              try {
                await fetch(`${origin}/api/summary`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    topicId: topic.topicId,
                    title: topic.title,
                    articles: topic.articles.map((a) => ({
                      title: a.title,
                      description: a.description,
                      sourceName: a.sourceName,
                      leaning: a.leaning,
                    })),
                  }),
                })
              } catch {
                // silent
              }
            }),
          )
        }

        console.log(`[refresh] Background summary generation complete`)
      } catch (err) {
        console.warn('[refresh] Background summary generation failed:', err)
      } finally {
        endTail('api/refresh')
      }
    })

    return NextResponse.json({
      category,
      country,
      countryName,
      topics: fresh.topics
        .filter((t) => t.coverage >= minCoverage)
        .slice(0, limit),
      cached: false,
      fresh: true,
      sourceCount: fresh.sourceCount,
      articleCount: fresh.articleCount,
      fetchedAt: new Date(fresh.updatedAt).toISOString(),
      ms: Date.now() - t0,
    })
  } catch (err) {
    return NextResponse.json(
      { error: 'Refresh failed', detail: String(err) },
      { status: 500 },
    )
  }
}

// ── usage-meter (Nov 16, 2026 emergency CPU attribution) ──
// ── bot-gate (Nov 17, 2026 CPU fix) ──
// The meter proved this route was the #2 in-route burner (359,572 cpuMs
// on Nov 16, 33% of all in-route CPU): 27 BOT-triggered requests, each
// running a FULL 21-24s RSS/GDELT re-aggregation — crawlers executing
// the home page's JS fired the auto-heal effect exactly like a user.
// Bots now get an instant 204 (no aggregation, no Firebase, no tails);
// cron-job.org / Vercel cron / real users are unaffected. trackRequest
// stays OUTSIDE the gate so tomorrow's report still counts bot hits —
// at ~0 cpuMs each, which is the before/after proof.
export const GET = trackRequest(
  'api/refresh',
  botGate(GET$),
)
