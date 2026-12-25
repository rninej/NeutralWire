/**
 * News cache layer backed by Firebase Realtime Database.
 *
 * Storage layout (under the database root):
 *
 *   newsCache/
 *     <category>/                          ← non-virtual categories
 *       updatedAt: <ms epoch>
 *       sourceCount: <number>
 *       articleCount: <number>
 *       topics: [ <TopicArticle>, ... ]
 *     <category>__<country>/               ← virtual categories (relevant, mycountry)
 *       updatedAt: <ms epoch>
 *       ...
 *
 * Each category is a single node so a page load = one read.
 * Writes are rate-limited per category to avoid hammering the DB
 * when multiple users land on the same category simultaneously.
 *
 * ── My Country cache stability ──
 * The `mycountry` category uses a LONGER cache TTL (30 min vs 5 min) and
 * MERGES old + new topics on refresh instead of replacing. This prevents
 * good stories from disappearing when a GDELT refresh returns fewer/worse
 * results (GDELT's results can vary between fetches). Old topics that are
 * still within the 48h freshness window are kept; new topics are added;
 * the combined set is re-ranked. The cache NEVER shrinks below its
 * previous size on a refresh — it only grows or stays the same.
 */

import { firebaseRead, firebaseWrite } from '@/lib/firebase-server'
import { meterStage, recordRun, trackStage } from '@/lib/usage-meter'
import { dropNearDuplicateTopics } from '@/lib/push/story-dedup'
import { writeTopicIndex } from '@/lib/topic-lookup'
import type { Category } from '@/lib/news-sources'
import type { CategoryCachePayload, TopicArticle } from '@/lib/news-aggregator'
import { MESH_PATHS, hashMeshNode, type MeshFeedNode } from '@/lib/mesh/mesh-protocol'
import { signManifest } from '@/lib/mesh/mesh-sign'

const ROOT = 'newsCache'
// Dec 2026 CPU fix: on-demand refresh TTL raised 30 → 60 min. Every stale-room
// view used to launch a full RSS/GDELT re-aggregation (~5-10s CPU each); the
// news still refreshes within an hour on view, and the cron keeps the main
// rooms moving in the background.
const STALE_MS = 60 * 60 * 1000 // 60 minutes — for RSS categories (was 30 min)
const MYCOUNTRY_STALE_MS = 60 * 60 * 1000 // 60 minutes — GDELT results are stable
const MIN_REFRESH_GAP_MS = 3 * 60 * 1000 // allow refresh every 3 min
const FRESHNESS_WINDOW_MS = 48 * 60 * 60 * 1000 // keep topics younger than 48h when merging

// ── CACHE VERSION ──
// Bump this number when the news sources change (e.g. new Indian RSS feeds
// added) or when the clustering logic changes. Old caches with a different
// version are treated as STALE and REPLACED (not merged) on the next refresh.
//
// This is the mechanism that forces neutralwire.org to refresh its My Country
// cache after a deploy — without it, old bad data (e.g. UK news in the India
// feed) would persist for up to 24h via the merge logic.
//
// Version history:
//   1 — initial (before Indian sources were added)
//   2 — added NDTV, Indian Express, Hindustan Times, Economic Times
//   3 — added second-pass keyword filter
//   4 — added third-pass UK blocklist
//   5 — synchronous refresh on stale cache (was using after() which Vercel kills)
//       + cron now rotates through ALL categories (was only relevant/GB)
//   6 — AI image-content verification (the "Tesco fix"): images are now
//       vision-checked against their headline; og:image scraping is
//       redirect-guarded. Bumped so every cached topic re-picks its image
//       through the new verified pipeline on the first refresh post-deploy.
//   7 — title cleaner strips WATCH prefixes ("WATCH:", "WATCH LIVE:") and
//       trailing "- WATCH" fragments, and articles now carry a videoUrl
//       (RSS media:content/enclosure video + YouTube-channel-source links)
//       for the experimental Watch button. Bumped so every cached topic's
//       title is re-cleaned and video data backfills on the first refresh.
const CACHE_VERSION = 7

// ---------- In-process refresh bookkeeping ----------
const REFRESH_IN_FLIGHT = new Map<string, Promise<CategoryCachePayload | null>>()
const LAST_REFRESH_AT = new Map<string, number>()

// ---------- Cross-instance refresh claim (Dec 2026 CPU fix) ----------
// In-memory REFRESH_IN_FLIGHT only dedupes inside ONE warm instance. Vercel
// Fluid Compute can run several cold instances at once, and the meter showed
// the SAME room aggregated 3 times within 12 seconds (7-10s CPU each) by
// /api/news tails + /api/refresh + the cron all seeing `stale` together.
// A tiny Firebase claim (60-120s TTL, released when done) makes one room
// refresh single-flight across every instance.
const REFRESH_CLAIM_ROOT = 'refreshClaims'
const REFRESH_CLAIM_TTL_MS = 2 * 60 * 1000
let claimSeq = 0

async function claimRoomRefresh(key: string): Promise<{
  ok: boolean
  path: string
}> {
  const owner = `${Date.now().toString(36)}-${(claimSeq++).toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`
  const path = `${REFRESH_CLAIM_ROOT}/${key.replace(/[^a-zA-Z0-9_]/g, '_')}`
  try {
    const existing = await firebaseRead<{ at?: number }>(path)
    if (
      existing &&
      typeof existing.at === 'number' &&
      Date.now() - existing.at < REFRESH_CLAIM_TTL_MS
    ) {
      return { ok: false, path }
    }
    const wrote = await firebaseWrite(path, { at: Date.now(), owner })
    if (!wrote) return { ok: true, path } // fail open — never block a refresh on a lock hiccup
    const check = await firebaseRead<{ owner?: string }>(path)
    return { ok: check?.owner === owner, path }
  } catch {
    return { ok: true, path }
  }
}

/**
 * Returns true if this category is virtual (depends on the visitor's country).
 */
export function isVirtualCategory(category: Category): boolean {
  return category === 'relevant' || category === 'mycountry'
}

/**
 * Build the Firebase path for a (category, country) pair.
 * Non-virtual categories ignore the country.
 */
export function cachePath(category: Category, country: string = ''): string {
  if (isVirtualCategory(category)) {
    // Sanitise country code — only allow A-Z.
    const c = (country || 'INT').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) || 'INT'
    return `${ROOT}/${category}__${c}`
  }
  return `${ROOT}/${category}`
}

/**
 * Read the cached payload for a category. Returns null if missing or
 * unreadable. Never throws.
 *
 * Also NORMALIZES the topics on the way out: any malformed entry (e.g. a
 * nested-object imageUrl written by a buggy write) is coerced to a clean
 * string | null so bad cache data can never crash clients
 * (imageUrl.split / encodeURIComponent assume strings).
 */
export async function readCachedNews(
  category: Category,
  country: string = '',
  opts?: { revalidate?: number },
): Promise<CategoryCachePayload | null> {
  const payload = await firebaseRead<CategoryCachePayload>(
    cachePath(category, country),
    opts,
  )
  if (!payload || !Array.isArray(payload.topics)) return null
  payload.topics = payload.topics.map((t) => {
    if (!t || typeof t !== 'object') return t
    return {
      ...t,
      imageUrl: typeof t.imageUrl === 'string' && t.imageUrl ? t.imageUrl : null,
      articles: Array.isArray(t.articles)
        ? t.articles.map((a) =>
            a && typeof a === 'object'
              ? { ...a, imageUrl: typeof a.imageUrl === 'string' && a.imageUrl ? a.imageUrl : null }
              : a,
          )
        : [],
    }
  })
  return payload
}

/**
 * Write the server-signed mesh manifest for a room (best-effort).
 *
 * The P2P mesh relay (experimental, src/lib/mesh/) serves feeds peer to
 * peer; its integrity model is this manifest: the SHA-256 of the room's
 * SLIM cache node, signed with the mesh private key. Clients verify with
 * the embedded public key, so even though the RTDB is public-write, no
 * client can forge a manifest a peer will accept.
 *
 * MUST use the exact same slim normalization as clients (hashMeshNode →
 * slimNodeForMesh in mesh-protocol.ts) — that function is deliberately
 * shared so server and browser always agree byte-for-byte.
 *
 * ⚠️ ROOM KEY PARITY (the Sep-16 incident): clients address a room as the
 * BARE cache key (meshRoomFor → "relevant__GB"), reading the manifest at
 * meshManifest/<room>. This function therefore MUST receive the bare key
 * too — passing cachePath() ("newsCache/relevant__GB") wrote manifests to
 * meshManifest/newsCache/<room> AND signed them over the wrong room
 * string, so no relay could ever verify and every load logged
 * "relay load: mismatch". The strip below makes both inputs identical.
 *
 * Failure is silent on purpose: a missing manifest just means the mesh
 * can't verify (clients fall back to the normal server path); it must
 * never break a cache write.
 */
async function writeMeshManifest(
  cachePathStr: string,
  payload: CategoryCachePayload,
): Promise<void> {
  const t0 = Date.now()
  try {
    const room = cachePathStr.replace(/^newsCache\//, '')
    const node: MeshFeedNode = {
      updatedAt: payload.updatedAt,
      sourceCount: payload.sourceCount,
      articleCount: payload.articleCount,
      cacheVersion: payload.cacheVersion,
      topics: payload.topics,
    }
    const hash = await hashMeshNode(node)
    const sig = await signManifest(room, hash, payload.updatedAt, payload.cacheVersion ?? 0)
    if (!sig) return
    await firebaseWrite(MESH_PATHS.manifest(room), {
      hash,
      updatedAt: payload.updatedAt,
      v: payload.cacheVersion ?? 0,
      sig,
    })
  } catch (err) {
    console.warn(`[news-cache] mesh manifest for ${cachePathStr} failed:`, err)
  } finally {
    // usage-meter: SHA-256 over the room + Ed25519 signing = real CPU per
    // refresh — counted so tomorrow's report can price the mesh layer.
    trackStage('agg', 'mesh-manifest-sign', Date.now() - t0)
  }
}

/**
 * Re-sign + rewrite the mesh manifest for a cache room from the LIVE node
 * (used by /api/debug/ai-fix, which patches topics directly in newsCache
 * outside the normal refresh path — without this, every "Make AI Fix"
 * action silently breaks manifest/hash parity for that room and its mesh
 * relay fails closed with "relay load: mismatch" until the next refresh).
 */
export async function refreshMeshManifestForRoom(cacheKey: string): Promise<void> {
  try {
    const payload = await firebaseRead<CategoryCachePayload>(
      cacheKey.startsWith('newsCache/') ? cacheKey : `newsCache/${cacheKey}`,
    )
    if (!payload || !Array.isArray(payload.topics)) return
    await writeMeshManifest(cacheKey.replace(/^newsCache\//, ''), {
      ...payload,
      cacheVersion: typeof payload.cacheVersion === 'number' ? payload.cacheVersion : 0,
    })
  } catch {
    // best-effort — the mesh just falls back until the next refresh
  }
}

/**
 * Write the cached payload for a category. Updates the updatedAt timestamp
 * and stamps the current CACHE_VERSION so future reads can detect when the
 * cache is from an older source set.
 *
 * ── Near-duplicate drop (Sep 2026) ──
 * Rooms are REPLACED on every refresh and topicId is derived from the
 * title, so the same event re-headlined across refreshes (or fetched
 * through both RSS and GDELT) entered the room as a SECOND topic — the
 * feed and the briefing candidates then showed/sent the same news twice
 * (the OpenAI/Australia complaint). dropNearDuplicateTopics keeps the
 * higher-ranked (fresher/better-covered) twin and drops the rest BEFORE
 * the room, mesh manifest, topic index and sitemap ever see them.
 */
export async function writeCachedNews(
  category: Category,
  country: string,
  topics: TopicArticle[],
  articleCount: number,
  sourceCount: number,
): Promise<boolean> {
  const dedupedTopics = dropNearDuplicateTopics(topics)
  if (dedupedTopics.length !== topics.length) {
    console.log(
      `[news-cache] near-dup drop in ${cachePath(category, country)}: ${topics.length} → ${dedupedTopics.length}`,
    )
  }
  const payload: CategoryCachePayload = {
    updatedAt: Date.now(),
    sourceCount,
    articleCount,
    topics: dedupedTopics,
    cacheVersion: CACHE_VERSION,
  }
  const path = cachePath(category, country)
  const w0 = Date.now()
  const ok = await firebaseWrite(path, payload)
  if (ok) {
    // Mesh manifest for this room — AWAITED (not void) so a serverless
    // instance suspended right after the response can never kill the
    // signature write mid-flight (the Sep-16 manifests-stuck-at-deploy
    // failure mode; adds only ~200ms to a multi-second refresh).
    await writeMeshManifest(path, payload)
    // Topic index (topicId → room) — AWAITED alongside the manifest.
    // This is what makes findTopicAnywhere O(1): shared-link page loads,
    // og-image bot crawls and /api/topic lookups resolve with ONE ~30B
    // index read + ONE room read (ETag-cached) instead of scanning up to
    // 48 rooms (up to 6.44MB per lookup — a top driver of the 6.2GB/month
    // Firebase download bill). One small PATCH (~1-2KB) per refresh.
    const room = path.replace(/^newsCache\//, '')
    await writeTopicIndex(room, dedupedTopics)
  }
  trackStage('agg', 'cache-write-total', Date.now() - w0)
  return ok
}

/**
 * Decide whether a cached payload is stale.
 * My Country uses a longer TTL (30 min) because GDELT results are stable
 * and frequent refreshes cause good stories to disappear.
 *
 * Also returns true if the cache VERSION doesn't match — this forces a
 * full refresh (and skip-merge) when the source list or clustering logic
 * has changed since the cache was written.
 */
export function isStale(payload: CategoryCachePayload | null, category?: Category): boolean {
  if (!payload) return true
  if (typeof payload.updatedAt !== 'number') return true
  // Version mismatch → stale (forces full refresh + skip merge)
  if (payload.cacheVersion !== CACHE_VERSION) return true
  const ttl = category === 'mycountry' ? MYCOUNTRY_STALE_MS : STALE_MS
  return Date.now() - payload.updatedAt > ttl
}

/**
 * Returns true if we should kick off a background refresh for this category
 * on this server instance (rate-limited locally).
 */
export function canRefresh(category: Category, country: string = ''): boolean {
  const key = cachePath(category, country)
  const last = LAST_REFRESH_AT.get(key) ?? 0
  return Date.now() - last >= MIN_REFRESH_GAP_MS
}

/**
 * Run a refresh (slow RSS/GDELT aggregate + Firebase write) and return the
 * new payload. Deduplicates concurrent refreshes for the same category.
 *
 * `aggregateFn` is injected so this module stays pure / testable.
 *
 * ── My Country merge logic ──
 * For `mycountry`, the refresh ALWAYS merges old + new topics instead of
 * replacing. This prevents good country-specific stories from disappearing
 * when a background refresh fetches a bad result (e.g. GDELT times out →
 * RSS fallback returns international news that isn't country-specific).
 *
 * Old topics still within the 24h freshness window are preserved; new
 * topics appear first (freshest); the combined set is capped at 40.
 * The cache NEVER shrinks below its previous good state on a refresh.
 */
export async function refreshCategory(
  category: Category,
  country: string,
  aggregateFn: (cat: Category) => Promise<{
    topics: TopicArticle[]
    articleCount: number
    sourceCount: number
  }>,
): Promise<CategoryCachePayload | null> {
  const key = cachePath(category, country)

  // If a refresh is already running for this category, piggyback on it.
  const inflight = REFRESH_IN_FLIGHT.get(key)
  if (inflight) return inflight

  // Cross-instance single-flight: another instance is already refreshing
  // this room → serve the current cache instead of burning another 5-10s CPU.
  const claim = await claimRoomRefresh(key)
  if (!claim.ok) {
    return readCachedNews(category, country)
  }

  const p = (async () => {
    try {
      // ── usage-meter (Nov 16, 2026) ──
      // EVERY full aggregation from ANY caller (cron refresh-all, the
      // /api/news 30-min-TTL background refresh, /api/refresh, first-miss
      // sync fills) funnels through here — this is the single point where
      // the suspected #1 Active-CPU burner is counted.
      const agg = await meterStage('agg', `full:${key}`, () => aggregateFn(category))
      recordRun('agg', {
        room: key,
        topics: agg?.topics?.length ?? 0,
        articles: agg?.articleCount ?? 0,
        src: key.includes('mycountry') ? 'gdelt' : 'rss',
      })
      trackStage('agg', 'all-rooms', 0, 1)

      // ── For mycountry: ALWAYS merge old + new topics ──
      //
      // WHY ALWAYS MERGE (was: only merge when < 10 new topics):
      // The previous "replace when >= 10 topics" policy RUINED feeds.
      // Here's what happened:
      //   1. India's feed was good (proper India news from GDELT)
      //   2. A background refresh triggered (30-min TTL)
      //   3. GDELT timed out → RSS fallback returned ≥10 topics of
      //      INTERNATIONAL news (not India-specific)
      //   4. Since the new result had ≥10 topics, the cache was REPLACED
      //      entirely → all the good India news was gone, replaced by
      //      random international news
      //
      // FIX: Always merge for mycountry. New topics come first (they're
      // the freshest), then old topics that are still within the 24h
      // freshness window and not already in the new set are preserved.
      // This way:
      //   - If the new fetch has good country news → it replaces the old
      //     set naturally (new topics appear at the top, old ones age out
      //     after 24h)
      //   - If the new fetch is a bad fallback (wrong country) → the old
      //     good topics are preserved and still appear in the feed
      //   - The cache never shrinks below its previous good state
      if (category === 'mycountry') {
        const oldCached = await readCachedNews(category, country)

        // ── SKIP MERGE if old cache is from a different version ──
        // When the source list changes (CACHE_VERSION bumped), old cache
        // data is from an old source set and may contain bad topics (e.g.
        // UK news in the India feed because Indian RSS sources weren't
        // configured yet). We do a FULL REPLACE instead of merging — this
        // discards all old topics and writes only the fresh fetch.
        // This is what makes neutralwire.org refresh My Country on the
        // next visitor after a deploy.
        if (oldCached && oldCached.cacheVersion !== CACHE_VERSION) {
          console.log(
            `[news-cache] mycountry: cache version mismatch (old=${oldCached.cacheVersion}, new=${CACHE_VERSION}) — full replace, skipping merge`,
          )
        } else if (oldCached && oldCached.topics && oldCached.topics.length > 0) {
          const now = Date.now()
          // Keep old topics that are still fresh (within 24h)
          const freshOldTopics = oldCached.topics.filter(
            (t) => now - t.latestSeen < 24 * 60 * 60 * 1000,
          )

          const newTopicIds = new Set(agg.topics.map((t) => t.topicId))
          const preservedOldTopics = freshOldTopics.filter(
            (t) => !newTopicIds.has(t.topicId),
          )

          // ── BAD FALLBACK DETECTION ──
          // If the new fetch returned very few topics (< 5) AND we have
          // a good set of old topics, the new fetch is likely a bad
          // RSS fallback (GDELT timed out → RSS returned international
          // news that the AI filter couldn't fully clean).
          //
          // In this case, put the OLD topics FIRST (they're verified
          // good country news) and the new (possibly bad) topics at the
          // END. This way users still see good country news at the top
          // even when the latest refresh was a fallback failure.
          //
          // If the new fetch returned >= 5 topics, trust it — it's
          // likely a good GDELT result. New topics go first (freshest).
          const isNewFetchBad = agg.topics.length < 5 && preservedOldTopics.length >= 5
          const finalTopics = isNewFetchBad
            ? [...preservedOldTopics, ...agg.topics].slice(0, 40) // old first, new at end
            : [...agg.topics, ...preservedOldTopics].slice(0, 40)  // new first (normal)

          console.log(
            `[news-cache] mycountry merge: ${agg.topics.length} new + ${preservedOldTopics.length} preserved old = ${finalTopics.length} total (was ${oldCached.topics.length})${isNewFetchBad ? ' [BAD FALLBACK: old topics prioritized]' : ''}`,
          )

          await writeCachedNews(category, country, finalTopics, agg.articleCount, agg.sourceCount)
          LAST_REFRESH_AT.set(key, Date.now())
          return {
            updatedAt: Date.now(),
            sourceCount: agg.sourceCount,
            articleCount: agg.articleCount,
            topics: finalTopics,
          } satisfies CategoryCachePayload
        }
      }

      // Default: replace the cache entirely (RSS categories)
      await writeCachedNews(category, country, agg.topics, agg.articleCount, agg.sourceCount)
      LAST_REFRESH_AT.set(key, Date.now())
      return {
        updatedAt: Date.now(),
        sourceCount: agg.sourceCount,
        articleCount: agg.articleCount,
        topics: agg.topics,
      } satisfies CategoryCachePayload
    } catch (err) {
      console.warn(`[news-cache] refresh ${key} failed:`, err)
      return null
    } finally {
      REFRESH_IN_FLIGHT.delete(key)
      // Release the cross-instance claim (best-effort).
      await firebaseWrite(claim.path, null).catch(() => {})
    }
  })()

  REFRESH_IN_FLIGHT.set(key, p)
  return p
}

export const CACHE_CONSTANTS = {
  STALE_MS,
  MYCOUNTRY_STALE_MS,
  MIN_REFRESH_GAP_MS,
} as const
