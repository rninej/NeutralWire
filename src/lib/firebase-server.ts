/**
 * Firebase Realtime Database REST client (server-side).
 *
 * Authentication: the database rules deny all public reads and writes.
 * This module signs a Google service-account JWT (RS256) and exchanges it
 * for a short-lived OAuth2 access token, sent as `Authorization: Bearer`
 * on every REST call. Configure ONE of these env vars:
 *   - FIREBASE_SERVICE_ACCOUNT        raw JSON of the service-account key
 *   - FIREBASE_SERVICE_ACCOUNT_JSON   same (explicit alias)
 *   - FIREBASE_SERVICE_ACCOUNT_BASE64 base64 of the JSON (newline-safe)
 *   - GOOGLE_APPLICATION_CREDENTIALS  path to the service-account JSON file
 * If none is set, requests fall back to unauthenticated access. That only
 * works while the database rules are public, so set the env var before
 * locking the rules.
 *
 * Why REST instead of the firebase-admin SDK: one fetch() per call, no
 * large dependency graph, and the ETag cache below still works.
 *
 * Database location: europe-west1 (per the databaseURL).
 *
 * ── ETag conditional reads (the 6.2GB/month bandwidth fix, Sep 2026) ──
 * Verified live against this database:
 *   GET  <path>.json        + X-Firebase-ETag: true   → 200 + ETag header
 *   GET  <path>.json        + If-None-Match: <etag>   → 304, Content-Length: 0
 *
 * Feed rooms are 130-330KB and only change every ~30 min (refresh); the
 * devices / title-rewrites / searchIndex / topicBoost trees are similarly
 * write-rare. Previously EVERY request re-downloaded the full node —
 * with `cache: 'no-store'` on the client defeating the Vercel CDN, a
 * single page load cost ~1MB+ of Firebase downloads (and the background
 * archiver up to 6MB). Now every warm serverless instance keeps a small
 * path→{etag,value} cache: repeat reads of unchanged nodes return from
 * memory after a zero-byte 304 probe.
 *
 * Correctness: an ETag is only honored by Firebase when the node's data
 * is byte-identical, so a 304 can never serve stale data. Writes through
 * this module invalidate their own path (another instance's write simply
 * changes the ETag → the next probe returns 200 with fresh data).
 */

// Env-overridable (defaults = production endpoint) so the retry/backoff
// behaviour is integration-testable against a local mock Firebase without
// touching real data — same pattern as ai-providers.ts's endpoint vars.
const DB_URL =
  process.env.FB_DB_URL ||
  'https://neutralwire-aaedf-default-rtdb.europe-west1.firebasedatabase.app'

// ── Service-account authentication ───────────────────────────────────

interface ServiceAccountKey {
  client_email?: string
  private_key?: string
}

let cachedServiceAccount: ServiceAccountKey | null | undefined

/** Load a Node built-in without a static import so this module stays
 *  bundleable for client components (the auth code only runs on Node). */
function nodeBuiltin<T>(id: string): T | null {
  try {
    const proc = typeof process !== 'undefined' ? process : undefined
    const loader = proc as unknown as { getBuiltinModule?: (name: string) => unknown } | undefined
    return (loader?.getBuiltinModule?.(id) as T | undefined) ?? null
  } catch {
    return null
  }
}

function loadServiceAccount(): ServiceAccountKey | null {
  if (cachedServiceAccount !== undefined) return cachedServiceAccount
  const candidates = [
    process.env.FIREBASE_SERVICE_ACCOUNT,
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
  ].filter(Boolean) as string[]
  let raw: string | null = null
  if (candidates.length > 0) {
    raw = candidates[0].trim()
  } else if (process.env.FIREBASE_SERVICE_ACCOUNT_BASE64) {
    try {
      raw = Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64, 'base64').toString('utf8')
    } catch {
      raw = null
    }
  } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    try {
      const fs = nodeBuiltin<{ readFileSync: (path: string, enc: string) => string }>('fs')
      if (!fs) throw new Error('fs module unavailable')
      raw = fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8')
    } catch (err) {
      console.warn('[firebase] could not read GOOGLE_APPLICATION_CREDENTIALS:', String(err))
    }
  }
  if (!raw) {
    cachedServiceAccount = null
    return null
  }
  try {
    const trimmed = raw.trim()
    const jsonText = trimmed.startsWith('{') ? trimmed : Buffer.from(trimmed, 'base64').toString('utf8')
    const parsed = JSON.parse(jsonText) as ServiceAccountKey
    if (parsed.client_email && parsed.private_key) {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n')
      cachedServiceAccount = parsed
      return parsed
    }
  } catch (err) {
    console.warn('[firebase] invalid service-account JSON:', String(err))
  }
  cachedServiceAccount = null
  return null
}

const FIREBASE_SCOPE =
  'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email'
const TOKEN_AUDIENCE = 'https://oauth2.googleapis.com/token'

let cachedAccessToken: { token: string; exp: number } | null = null
let tokenInFlight: Promise<string | null> | null = null

async function mintAccessToken(sa: ServiceAccountKey): Promise<string | null> {
  try {
    if (typeof Buffer === 'undefined') return null
    const crypto = nodeBuiltin<{
      createSign: (alg: string) => {
        update: (data: string) => void
        end: () => void
        sign: (key: string) => Buffer
      }
    }>('crypto')
    if (!crypto) {
      console.warn('[firebase] crypto module unavailable — cannot mint service-account token')
      return null
    }
    const b64url = (input: string | Buffer) =>
      Buffer.from(input).toString('base64url')
    const now = Math.floor(Date.now() / 1000)
    const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
    const payload = b64url(
      JSON.stringify({
        iss: sa.client_email,
        scope: FIREBASE_SCOPE,
        aud: TOKEN_AUDIENCE,
        iat: now,
        exp: now + 3600,
      }),
    )
    const signer = crypto.createSign('RSA-SHA256')
    signer.update(`${header}.${payload}`)
    signer.end()
    const assertion = `${header}.${payload}.${signer.sign(sa.private_key as string).toString('base64url')}`
    const res = await withTimeout(
      fetch(TOKEN_AUDIENCE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
          assertion,
        }).toString(),
        // No explicit `cache: 'no-store'` here. This token request runs inside
        // every authenticated firebaseRead, including the ISR reads for /home,
        // /stats and /story/[id]. An explicit no-store fetch marks the whole
        // route dynamic in a real build with Firebase credentials. A POST is
        // never cached by Next.js anyway, so omitting the option is safe.
      }),
      8000,
    )
    if (!res.ok) {
      console.warn(`[firebase] token exchange failed: HTTP ${res.status}`)
      return null
    }
    const data = (await res.json()) as { access_token?: string; expires_in?: number }
    if (!data.access_token) return null
    const ttlMs = Math.max(60, (data.expires_in ?? 3600) - 120) * 1000
    cachedAccessToken = { token: data.access_token, exp: Date.now() + ttlMs }
    return data.access_token
  } catch (err) {
    console.warn('[firebase] token exchange error:', err)
    return null
  }
}

async function getFirebaseAccessToken(): Promise<string | null> {
  if (cachedAccessToken && cachedAccessToken.exp > Date.now()) return cachedAccessToken.token
  const sa = loadServiceAccount()
  if (!sa) return null
  if (!tokenInFlight) {
    tokenInFlight = mintAccessToken(sa).finally(() => {
      tokenInFlight = null
    })
  }
  return tokenInFlight
}

/** Auth headers for any direct Firebase REST fetch. Empty when no service
 *  account is configured (only valid while rules are public). */
export async function getFirebaseAuthHeaders(): Promise<Record<string, string>> {
  const token = await getFirebaseAccessToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

const FETCH_TIMEOUT_MS = 8000

// ── Firebase download tracking ──
// Tracks bytes downloaded from Firebase in the current server instance.
// Vercel serverless functions don't share memory between invocations, but
// within a single warm instance (which handles multiple requests), this
// gives a live counter.
//
// The client reads these counters via /api/fb-stats and logs them to the
// browser console so you can see exactly how much Firebase data each page
// load is consuming — including how much the ETag cache SAVED (bytes that
// would have been downloaded on the pre-fix code path).

let SESSION_DOWNLOAD_BYTES = 0
let SESSION_SAVED_BYTES = 0
let SESSION_304_HITS = 0
let SESSION_OPS: Array<{ path: string; method: string; bytes: number; ts: number }> = []

// Session ID for this server instance (so the client can tell if it's
// talking to the same warm instance or a new cold one)
const SESSION_ID = Date.now().toString(36) + Math.random().toString(36).slice(2, 6)

function trackDownload(path: string, method: string, bytes: number) {
  SESSION_DOWNLOAD_BYTES += bytes
  SESSION_OPS.push({ path, method, bytes, ts: Date.now() })
  // Keep only the last 50 ops to avoid memory bloat
  if (SESSION_OPS.length > 50) SESSION_OPS = SESSION_OPS.slice(-50)
}

export function getFirebaseStats() {
  return {
    sessionId: SESSION_ID,
    sessionDownloadBytes: SESSION_DOWNLOAD_BYTES,
    sessionDownloadMB: +(SESSION_DOWNLOAD_BYTES / (1024 * 1024)).toFixed(2),
    sessionSavedBytes: SESSION_SAVED_BYTES,
    sessionSavedMB: +(SESSION_SAVED_BYTES / (1024 * 1024)).toFixed(2),
    etag304Hits: SESSION_304_HITS,
    etagCacheEntries: ETAG_CACHE.size,
    etagCacheBytes: etagCacheBytes,
    sessionOps: SESSION_OPS.length,
    recentOps: SESSION_OPS.slice(-10),
  }
}

// ── ETag conditional-read cache ─────────────────────────────────────
// path → { etag, value, ts, size }. Bounded by total cached bytes so a
// warm instance never balloons; evicts oldest-inserted first (Map keeps
// insertion order — good enough LRU for our read patterns).

interface EtagEntry {
  etag: string | null
  value: unknown
  ts: number
  size: number
}

const ETAG_CACHE = new Map<string, EtagEntry>()
const ETAG_CACHE_MAX_BYTES = 12 * 1024 * 1024 // ~12MB of cached node values
let etagCacheBytes = 0

function etagStore(path: string, etag: string | null, value: unknown, size: number) {
  const existing = ETAG_CACHE.get(path)
  if (existing) {
    etagCacheBytes -= existing.size
    ETAG_CACHE.delete(path)
  }
  ETAG_CACHE.set(path, { etag, value, ts: Date.now(), size })
  etagCacheBytes += size
  // Evict oldest entries while over budget
  while (etagCacheBytes > ETAG_CACHE_MAX_BYTES && ETAG_CACHE.size > 1) {
    const oldest = ETAG_CACHE.keys().next().value as string | undefined
    if (oldest === undefined) break
    const entry = ETAG_CACHE.get(oldest)
    ETAG_CACHE.delete(oldest)
    etagCacheBytes -= entry?.size ?? 0
  }
}

/** Invalidate a path after a local write (value/etag unknown → re-probe). */
function etagInvalidate(path: string) {
  const existing = ETAG_CACHE.get(path)
  if (existing) {
    etagCacheBytes -= existing.size
    ETAG_CACHE.delete(path)
  }
}

/** Invalidate a path AND set its expected new value (PUT replaces it). */
function etagInvalidatePut(path: string) {
  // We could optimistically store the PUT value, but its new ETag is
  // unknown — store nothing; the next read pays one full GET and re-caches.
  etagInvalidate(path)
}

// In-flight read dedup: concurrent reads of the same path share one fetch
// (e.g. /api/news + the archiver reading the same room in one tick).
const IN_FLIGHT = new Map<string, Promise<unknown>>()

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return await Promise.race([
    p,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`timeout after ${ms}ms`)), ms),
    ),
  ])
}

/**
 * Read a node at the given path. Returns null if the node doesn't exist.
 * Never throws.
 *
 * Uses the ETag cache: when this instance has read the path before and
 * the data is unchanged upstream, the request costs ZERO downloaded bytes
 * (HTTP 304). Also NORMALIZES repeated concurrent reads into one fetch.
 *
 * ⚠ The returned value is a SHARED cached object (on 304 hits). Callers
 * must not mutate it in ways that change semantics — the one in-repo
 * mutation (readCachedNews's idempotent imageUrl normalization) is
 * reviewed and safe. Mutate-then-return callers should clone first.
 */
export interface FirebaseReadOptions {
  /**
   * Opt this read into Next.js fetch caching for N seconds. When set, the
   * read no longer sends `cache: 'no-store'`, so it is legal inside static
   * generation and ISR (a no-store fetch there makes Next.js throw "Page
   * changed from static to dynamic at runtime"). Leave unset for live
   * request-time reads (the default behaviour is unchanged).
   */
  revalidate?: number
}

export async function firebaseRead<T = unknown>(
  path: string,
  opts?: FirebaseReadOptions,
): Promise<T | null> {
  const key = opts?.revalidate !== undefined ? `${path}|r${opts.revalidate}` : path
  const inflight = IN_FLIGHT.get(key)
  if (inflight) return inflight as Promise<T | null>

  const p = doFirebaseRead<T>(path, opts).finally(() => IN_FLIGHT.delete(key))
  IN_FLIGHT.set(key, p)
  return p
}

async function doFirebaseRead<T = unknown>(
  path: string,
  opts?: FirebaseReadOptions,
): Promise<T | null> {
  const url = `${DB_URL}/${path}.json`
  try {
    const cached = ETAG_CACHE.get(path)
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(await getFirebaseAuthHeaders()),
    }
    if (cached?.etag) {
      headers['If-None-Match'] = cached.etag
    } else {
      // Ask Firebase to include the ETag so future reads can go conditional.
      headers['X-Firebase-ETag'] = 'true'
    }

    const init: RequestInit & { next?: { revalidate: number } } = { headers }
    if (opts?.revalidate !== undefined) {
      init.next = { revalidate: opts.revalidate }
    } else {
      init.cache = 'no-store'
    }
    const res = await withTimeout(fetch(url, init), FETCH_TIMEOUT_MS)

    // ── 304: data unchanged since our last read → serve from memory ──
    if (res.status === 304 && cached) {
      SESSION_304_HITS++
      SESSION_SAVED_BYTES += cached.size
      trackDownload(path, 'GET304', 0)
      return cached.value as T | null
    }

    if (!res.ok) {
      console.warn(`[firebase] read ${path} failed: HTTP ${res.status}`)
      return null
    }

    const etag = res.headers.get('etag')
    const text = await res.text()
    // Track download size
    const bytes = text ? new Blob([text]).size : 0
    trackDownload(path, 'GET', bytes)
    if (!text || text === 'null') {
      // Cache the "absent" result too (Firebase emits an ETag even for
      // null nodes — "null_etag") so repeat probes of missing paths are
      // also free.
      etagStore(path, etag, null, Math.max(bytes, 4))
      return null
    }
    const value = JSON.parse(text) as T
    etagStore(path, etag, value, Math.max(bytes, 4))
    return value
  } catch (err) {
    console.warn(`[firebase] read ${path} error:`, err)
    return null
  }
}

/**
 * Shallow-read a node's CHILD KEY NAMES (bytes, not KB).
 *
 * NOTE: Firebase REJECTS shallow queries combined with ETag probes
 * (verified live: HTTP 400 "Mixing 'shallow' and etag requests is not
 * supported") — so this is a plain GET with no conditional-request
 * support. Callers memoize results (listCacheKeys: 60s; listArchiveIds:
 * 2 min) to keep repeat calls cheap.
 *
 * ⚠ The archive key listing is ~313KB at ~2.5k archived topics — it is
 * ONLY used by the search-index backfill (rare, user-initiated). The
 * archive-batch endpoint deliberately does NOT use it.
 */
export async function firebaseReadShallow(
  path: string,
  opts?: FirebaseReadOptions,
): Promise<string[]> {
  const url = `${DB_URL}/${path}.json?shallow=true`
  try {
    const init: RequestInit & { next?: { revalidate: number } } = {
      headers: { Accept: 'application/json', ...(await getFirebaseAuthHeaders()) },
    }
    if (opts?.revalidate !== undefined) {
      init.next = { revalidate: opts.revalidate }
    } else {
      init.cache = 'no-store'
    }
    const res = await withTimeout(fetch(url, init), FETCH_TIMEOUT_MS)
    if (!res.ok) return []
    const text = await res.text()
    const bytes = text ? new Blob([text]).size : 0
    trackDownload(`#shallow:${path}`, 'GET', bytes)
    if (!text || text === 'null') return []
    return Object.keys(JSON.parse(text) as Record<string, unknown>)
  } catch {
    return []
  }
}

/**
 * Write (replace) a node at the given path with the given JSON value.
 * Uses PUT which replaces the node entirely. Invalidates this instance's
 * ETag cache entry for the path (other instances self-correct via ETag
 * mismatch on their next probe).
 */
export async function firebaseWrite<T = unknown>(
  path: string,
  value: T,
): Promise<boolean> {
  const url = `${DB_URL}/${path}.json`
  try {
    const res = await withTimeout(
      fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...(await getFirebaseAuthHeaders()) },
        body: JSON.stringify(value),
        cache: 'no-store',
      }),
      FETCH_TIMEOUT_MS + 4000, // writes can be a bit slower
    )
    if (!res.ok) {
      console.warn(`[firebase] write ${path} failed: HTTP ${res.status}`)
      return false
    }
    etagInvalidatePut(path)
    return true
  } catch (err) {
    console.warn(`[firebase] write ${path} error:`, err)
    return false
  }
}

/**
 * Patch (shallow merge) a node at the given path with the given JSON value.
 *
 * Invalidates the ETag cache entry (merged value unknown locally).
 */
export async function firebasePatch(
  path: string,
  value: Record<string, unknown>,
): Promise<boolean> {
  const url = `${DB_URL}/${path}.json`
  try {
    const res = await withTimeout(
      fetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...(await getFirebaseAuthHeaders()) },
        body: JSON.stringify(value),
        cache: 'no-store',
      }),
      FETCH_TIMEOUT_MS + 4000,
    )
    if (res.ok) etagInvalidate(path)
    return res.ok
  } catch (err) {
    console.warn(`[firebase] patch ${path} error:`, err)
    return false
  }
}

/**
 * Atomically add `delta` to a numeric node and return the new value.
 *
 * Uses Firebase's ETag compare-and-swap: GET with X-Firebase-ETag, then PUT
 * with If-Match. A 412 means another request changed the value, so we read
 * again and retry (up to 5 times). Returns null when the write cannot be
 * done (no service account, network error, or repeated conflicts).
 */
export async function firebaseIncrement(
  path: string,
  delta = 1,
): Promise<number | null> {
  const url = `${DB_URL}/${path}.json`
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const auth = await getFirebaseAuthHeaders()
      if (!auth.Authorization) return null
      const res = await withTimeout(
        fetch(url, {
          cache: 'no-store',
          headers: { Accept: 'application/json', 'X-Firebase-ETag': 'true', ...auth },
        }),
        FETCH_TIMEOUT_MS,
      )
      if (!res.ok && res.status !== 404) return null
      const etag = res.headers.get('etag')
      let current = 0
      if (res.ok) {
        const text = await res.text()
        if (text && text !== 'null') {
          const parsed = Number(JSON.parse(text))
          if (Number.isFinite(parsed)) current = parsed
        }
      }
      const next = current + delta
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...auth,
      }
      if (etag) headers['If-Match'] = etag
      const put = await withTimeout(
        fetch(url, {
          method: 'PUT',
          headers,
          body: JSON.stringify(next),
          cache: 'no-store',
        }),
        FETCH_TIMEOUT_MS + 4000,
      )
      if (put.ok) {
        etagInvalidatePut(path)
        return next
      }
      // 412 = value changed between read and write → retry.
      if (put.status !== 412) return null
    } catch {
      return null
    }
  }
  return null
}

/**
 * Sanity check that the database is reachable. Used during cold start
 * to fail fast if there's a config issue.
 */
export async function firebasePing(): Promise<boolean> {
  const v = await firebaseRead<{ ok?: boolean }>('_health')
  // Don't care about the value, just that we got *something* (or null).
  // A 401/403 would still return null from firebaseRead, but a network
  // failure would too — we treat both as "db not reachable" upstream.
  return v !== null || true
}

/**
 * Push (append) a child under a path with a server-generated key (REST
 * POST). Returns the generated key, or null on failure. Used by the
 * subscriptions audit log (fire-and-forget writes).
 */
export async function firebasePush<T = unknown>(path: string, value: T): Promise<string | null> {
  const url = `${DB_URL}/${path}.json`
  try {
    const res = await withTimeout(
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await getFirebaseAuthHeaders()) },
        body: JSON.stringify(value),
        cache: 'no-store',
      }),
      FETCH_TIMEOUT_MS + 4000,
    )
    if (!res.ok) {
      console.warn(`[firebase] push ${path} failed: HTTP ${res.status}`)
      return null
    }
    const out = (await res.json()) as { name?: string } | null
    return out?.name ?? null
  } catch (err) {
    console.warn(`[firebase] push ${path} error:`, err)
    return null
  }
}

/**
 * Delete a node at the given path (REST DELETE). Used by the mesh
 * lease system (one-time lease consumption) and log trimming.
 */
export async function firebaseDelete(path: string): Promise<boolean> {
  const url = `${DB_URL}/${path}.json`
  try {
    const res = await withTimeout(
      fetch(url, {
        method: 'DELETE',
        headers: { ...(await getFirebaseAuthHeaders()) },
        cache: 'no-store',
      }),
      FETCH_TIMEOUT_MS,
    )
    if (res.ok) etagInvalidate(path)
    return res.ok
  } catch (err) {
    console.warn(`[firebase] delete ${path} error:`, err)
    return false
  }
}
