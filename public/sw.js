// NeutralWire service worker v33: network-first pages, cache-first static assets,
// versioned caches, offline visited pages, push notifications, stats/counter bypass.
const SHELL_CACHE = 'neutralwire-shell-v33'
const API_CACHE = 'neutralwire-api-v33'
const IMG_CACHE = 'neutralwire-img-v33'
const CURRENT_CACHES = new Set([SHELL_CACHE, API_CACHE, IMG_CACHE])
const STATIC_ASSETS = ['/manifest.webmanifest', '/manifest.json', '/favicon-32.png', '/icon-192.png', '/icon-512.png', '/']
const MAX_API_ENTRIES = 60
const MAX_IMG_ENTRIES = 80
const MAX_AGE_MS = 12 * 60 * 60 * 1000
const REVALIDATE_NEWS_MS = 5 * 60 * 1000 // /api/news + /api/topic (matches CDN s-maxage)
const REVALIDATE_SUMMARY_MS = 60 * 60 * 1000 // /api/summary (immutable once generated)
/**
* Age of a cached response in ms, from its Date header. Returns Infinity
* when the age can't be determined (forces revalidation — safe default).
*/
function cachedAgeMs(cached) {
try {
const d = cached.headers.get('date')
if (!d) return Infinity
const t = new Date(d).getTime()
if (!isFinite(t)) return Infinity
return Date.now() - t
} catch {
return Infinity
}
}
self.addEventListener('install', (event) => {
event.waitUntil(
caches.open(SHELL_CACHE).then((cache) =>
Promise.allSettled(
STATIC_ASSETS.map((url) =>
fetch(url, { cache: 'no-store' })
.then((res) => res.ok ? cache.put(url, res) : null)
.catch(() => null),
),
),
),
)
self.skipWaiting()
})
self.addEventListener('activate', (event) => {
event.waitUntil(
(async () => {
const names = await caches.keys()
await Promise.all(
names
.filter(
(n) =>
n.startsWith('neutralwire-') && !CURRENT_CACHES.has(n),
)
.map((n) => caches.delete(n)),
)
await sweepCache(API_CACHE, MAX_API_ENTRIES)
await sweepCache(IMG_CACHE, MAX_IMG_ENTRIES)
})(),
)
self.clients.claim()
})
/**
* Evict stale + excess entries from a cache.
* - Entries older than MAX_AGE_MS are deleted.
* - If the cache still has more than maxEntries, the oldest are evicted
*   (LRU by the cache's internal insertion order, which Response objects
*   don't directly expose — we approximate by the Date header if present,
*   otherwise by the order keys() returns them).
*/
async function sweepCache(cacheName, maxEntries) {
try {
const cache = await caches.open(cacheName)
const keys = await cache.keys()
if (keys.length === 0) return
const now = Date.now()
const toDelete = []
for (const req of keys) {
try {
const res = await cache.match(req)
if (!res) continue
const dateHeader = res.headers.get('date')
if (dateHeader) {
const entryTime = new Date(dateHeader).getTime()
if (now - entryTime > MAX_AGE_MS) {
toDelete.push(req)
}
}
} catch {
toDelete.push(req)
}
}
const remaining = keys.length - toDelete.length
if (remaining > maxEntries) {
const excess = remaining - maxEntries
const notYetDeleted = keys.filter((k) => !toDelete.includes(k))
for (let i = 0; i < excess && i < notYetDeleted.length; i++) {
toDelete.push(notYetDeleted[i])
}
}
await Promise.all(toDelete.map((req) => cache.delete(req)))
if (toDelete.length > 0) {
console.log(`[SW] evicted ${toDelete.length} entries from ${cacheName} (was ${keys.length})`)
}
} catch (err) {
console.warn('[SW] sweep failed:', err)
}
}
/**
* Put a response into a cache AND enforce the max-entries cap.
* After putting, if the cache exceeds maxEntries, evict the oldest entries.
* This runs fire-and-forget (not awaited) so it doesn't block the response.
*/
async function putWithEviction(cacheName, request, response, maxEntries) {
try {
const url = request.url || ''
if (!url.startsWith('http://') && !url.startsWith('https://')) return
const cache = await caches.open(cacheName)
await cache.put(request, response)
const keys = await cache.keys()
if (keys.length > maxEntries) {
const excess = keys.length - maxEntries
const toEvict = keys.slice(0, excess)
await Promise.all(toEvict.map((req) => cache.delete(req)))
}
} catch (err) {
console.warn('[SW] putWithEviction failed:', err)
}
}
const OFFLINE_PAGE_HTML = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>NeutralWire — Offline</title><style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;background:#0a0a0a;color:#fff;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px;text-align:center}
.status{font-size:15px;color:#888}
</style></head><body>
<div class="status" id="status">Waiting for connection… NeutralWire will load automatically when you're back online.</div>
<script>
window.addEventListener('online',function(){window.location.reload()});
setInterval(function(){fetch('/',{method:'HEAD',cache:'no-store'}).then(function(){window.location.reload()}).catch(function(){})},2500);
</script>
</body></html>`
self.addEventListener('fetch', (event) => {
const req = event.request
if (req.method !== 'GET') return
const reqUrl = new URL(req.url)
if (reqUrl.origin !== self.location.origin) return
if (
reqUrl.pathname === '/stats' ||
reqUrl.pathname.startsWith('/stats/') ||
reqUrl.pathname === '/api/stats' ||
reqUrl.pathname.startsWith('/api/stats/') ||
/(?:^|\/)(?:count|counter)(?:\/|$)/.test(reqUrl.pathname) ||
reqUrl.pathname.includes('goatcounter')
) {
return
}
if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
event.respondWith(
(async () => {
const NAV_TIMEOUT_MS = 2500
const NAV_HARD_TIMEOUT_MS = 45000
const networkPromise = fetch(req, { cache: 'no-store' })
const isPassable = (r) =>
r && (r.ok || r.status === 404 || r.type === 'opaqueredirect' ||
(r.status >= 300 && r.status < 400))
let networkRes = null
try {
networkRes = await Promise.race([
networkPromise,
new Promise((_, reject) =>
setTimeout(() => reject(new Error('nav-timeout')), NAV_TIMEOUT_MS),
),
])
} catch {
networkRes = null
}
if (isPassable(networkRes)) {
if (networkRes.ok) putWithEviction(SHELL_CACHE, req, networkRes.clone(), 5)
return networkRes
}
const cached = await caches.match(req)
if (cached) {
networkPromise
.then((res) => {
if (res.ok) putWithEviction(SHELL_CACHE, req, res.clone(), 5)
})
.catch(() => {})
return cached
}
try {
networkRes = await Promise.race([
networkPromise,
new Promise((_, reject) =>
setTimeout(() => reject(new Error('nav-hard-timeout')), NAV_HARD_TIMEOUT_MS),
),
])
} catch {
networkRes = null
}
if (isPassable(networkRes)) {
if (networkRes.ok) putWithEviction(SHELL_CACHE, req, networkRes.clone(), 5)
return networkRes
}
return new Response(OFFLINE_PAGE_HTML, {
headers: { 'Content-Type': 'text/html' },
})
})(),
)
return
}
if (req.url.includes('/_next/static/') || req.url.match(/\.(js|css|png|jpg|jpeg|gif|svg|ico|woff|woff2)$/)) {
event.respondWith(
caches.match(req).then((cached) => {
if (cached) return cached
return fetch(req).then((res) => {
if (res.ok) {
putWithEviction(SHELL_CACHE, req, res.clone(), 200)
}
return res
})
}),
)
return
}
if (req.url.includes('/api/news')) {
event.respondWith(
(async () => {
const cache = await caches.open(API_CACHE)
const cached = await cache.match(req)
const cachedIsPending =
cached && (cached.headers.get('cache-control') || '').includes('no-store')
if (cached && !cachedIsPending && cachedAgeMs(cached) <= REVALIDATE_NEWS_MS) {
return cached
}
try {
const res = await fetch(req)
const resIsPending = (res.headers.get('cache-control') || '').includes('no-store')
if (res.ok && !resIsPending) {
putWithEviction(API_CACHE, req, res.clone(), MAX_API_ENTRIES)
}
if (res.ok && cachedIsPending) {
cache.delete(req).catch(function () {})
}
return res
} catch {
if (cached && !cachedIsPending) return cached
return new Response(
JSON.stringify({ topics: [], sourceCount: 0, articleCount: 0, pending: true }),
{ headers: { 'Content-Type': 'application/json' } },
)
}
})(),
)
return
}
if (req.url.includes('/api/summary')) {
event.respondWith(
(async () => {
const cache = await caches.open(API_CACHE)
const cached = await cache.match(req)
let networkFetch = null
if (!cached || cachedAgeMs(cached) > REVALIDATE_SUMMARY_MS) {
networkFetch = fetch(req)
.then((res) => {
if (res.ok) putWithEviction(API_CACHE, req, res.clone(), MAX_API_ENTRIES)
return res
})
.catch(() => null)
}
if (cached) return cached
const networkRes = await networkFetch
if (networkRes) return networkRes
return new Response(
JSON.stringify({ error: 'Offline — summary not cached' }),
{ status: 503, headers: { 'Content-Type': 'application/json' } },
)
})(),
)
return
}
if (req.url.match(/\/api\/topic\//)) {
event.respondWith(
(async () => {
const cache = await caches.open(API_CACHE)
const cached = await cache.match(req)
let networkFetch = null
if (!cached || cachedAgeMs(cached) > REVALIDATE_NEWS_MS) {
networkFetch = fetch(req)
.then((res) => {
if (res.ok) putWithEviction(API_CACHE, req, res.clone(), MAX_API_ENTRIES)
return res
})
.catch(() => null)
}
if (cached && cached.status >= 200 && cached.status < 300) {
return cached
}
const networkRes = await networkFetch
if (networkRes) return networkRes
return new Response(
JSON.stringify({ error: 'Offline — topic not cached' }),
{ status: 503, headers: { 'Content-Type': 'application/json' } },
)
})(),
)
return
}
if (req.url.includes('/api/img')) {
event.respondWith(
caches.match(req).then((cached) => {
if (cached) return cached
return fetch(req).then((res) => {
if (res.ok) {
putWithEviction(IMG_CACHE, req, res.clone(), MAX_IMG_ENTRIES)
}
return res
}).catch(() => {
return new Response('', { status: 503, headers: { 'Content-Type': 'text/plain' } })
})
}),
)
return
}
})
self.addEventListener('message', (event) => {
if (event.data && event.data.type === 'START_SCHEDULE_POLL') {
startSchedulePolling()
}
if (event.data && event.data.type === 'SKIP_WAITING') {
self.skipWaiting()
}
})
let schedulePollInterval = null
function startSchedulePolling() {
if (schedulePollInterval) return
checkScheduledNotifications()
schedulePollInterval = setInterval(checkScheduledNotifications, 30000)
}
async function checkScheduledNotifications() {
try {
const res = await fetch('/api/push/schedule', { cache: 'no-store' })
if (!res.ok) return
const data = await res.json()
if (data.pending && data.pending.length > 0) {
for (const item of data.pending) {
await fetch(`/api/push/schedule?id=${item.id}`, { cache: 'no-store' })
}
}
} catch {
}
}
const SW_FLAG_CACHE = 'nw-sw-flags-v1'
const SW_FLAG_KEY = '/nw-sw-flags'
const SW_FLAG_NAMES = ['notifRaiseFix']
let swFlagsMemo = null // loaded once per SW lifetime, updated by messages
async function readSwFlags() {
try {
const cache = await caches.open(SW_FLAG_CACHE)
const res = await cache.match(SW_FLAG_KEY)
if (!res) return {}
const flags = await res.json()
return flags && typeof flags === 'object' ? flags : {}
} catch {
return {}
}
}
async function getSwFlag(name, fallback) {
if (!swFlagsMemo) swFlagsMemo = await readSwFlags()
const v = swFlagsMemo[name]
return typeof v === 'boolean' ? v : fallback
}
async function saveSwFlags(next) {
swFlagsMemo = next
try {
const cache = await caches.open(SW_FLAG_CACHE)
await cache.put(SW_FLAG_KEY, new Response(JSON.stringify(next)))
} catch {
}
}
self.addEventListener('message', (event) => {
const data = event.data
if (!data || typeof data !== 'object') return
if (data.type === 'SKIP_WAITING') {
self.skipWaiting()
return
}
if (data.type === 'NW_SW_FLAGS') {
event.waitUntil(
(async () => {
if (!swFlagsMemo) swFlagsMemo = await readSwFlags()
const next = { ...swFlagsMemo }
let changed = false
for (const name of SW_FLAG_NAMES) {
if (typeof data[name] === 'boolean' && data[name] !== next[name]) {
next[name] = data[name]
changed = true
}
}
if (changed) await saveSwFlags(next)
})(),
)
}
})
self.addEventListener('push', (event) => {
let data = {
title: 'NeutralWire',
body: 'New update',
url: '/',
icon: '/icon-192.png',
badge: '/badge-96.png',
image: null,
tag: 'neutralwire',
notifId: null,
likeButton: true,
}
try {
if (event.data) {
data = { ...data, ...event.data.json() }
}
} catch {
if (event.data) {
data.body = event.data.text()
}
}
const toAbs = (u) => {
if (!u || typeof u !== 'string') return u
try {
return new URL(u, self.location.origin).href
} catch {
return u
}
}
const actions =
data.likeButton === false
? [{ action: 'dislike', title: 'Not Interested', icon: '/icon-192.png' }]
: [
{ action: 'like', title: 'Like', icon: '/badge-96.png' },
{ action: 'dislike', title: 'Not Interested', icon: '/icon-192.png' },
]
const options = {
body: data.body,
icon: toAbs(data.icon),
badge: toAbs(data.badge),
tag: data.tag,
data: {
url: data.url,
notifId: data.notifId,
topicTitle: data.body,
likeButton: data.likeButton !== false,
},
image: data.image ? toAbs(data.image) : data.image,
actions: actions.map((a) => ({ ...a, icon: toAbs(a.icon) })),
}
event.waitUntil(
self.registration.showNotification(data.title, options),
)
})
self.addEventListener('notificationclick', (event) => {
const isLike = event.action === 'like'
const isNotInterested = event.action === 'dislike'
event.notification.close()
let url = event.notification.data?.url || '/'
const notifId = event.notification.data?.notifId
const topicTitle = event.notification.data?.topicTitle || ''
let topicId = null
try {
const urlObj = new URL(url, self.location.origin)
topicId = urlObj.searchParams.get('topic')
} catch {
const match = url.match(/[?&]topic=([^&]+)/)
if (match) topicId = match[1]
}
if (isLike && topicId) {
try {
const u = new URL(url, self.location.origin)
u.searchParams.set('like', '1')
url = u.pathname + u.search
} catch {
url = url + (url.includes('?') ? '&' : '?') + 'like=1'
}
}
event.waitUntil((async () => {
const trackHeaders = { 'Content-Type': 'application/json' }
if (isNotInterested) {
fetch('/api/notification/feedback', {
method: 'POST',
headers: trackHeaders,
body: JSON.stringify({ notifId, action: 'dislike', title: topicTitle }),
}).catch(() => {})
} else if (isLike) {
fetch('/api/notification/feedback', {
method: 'POST',
headers: trackHeaders,
body: JSON.stringify({ notifId, action: 'like', title: topicTitle, topicId }),
}).catch(() => {})
if (notifId) {
fetch('/api/notification/track', {
method: 'POST',
headers: trackHeaders,
body: JSON.stringify({ notifId, action: 'click', title: topicTitle }),
}).catch(() => {})
}
} else if (notifId) {
fetch('/api/notification/track', {
method: 'POST',
headers: trackHeaders,
body: JSON.stringify({ notifId, action: 'click', title: topicTitle }),
}).catch(() => {})
}
if (isNotInterested) return
const raiseFixOn = await getSwFlag('notifRaiseFix', true)
const clients = await self.clients.matchAll({
type: 'window',
includeUncontrolled: true,
})
let targetClient = null
for (const client of clients) {
if (client.url.includes(self.location.origin)) {
targetClient = client
break
}
}
if (targetClient) {
if (!raiseFixOn) {
let focused = false
try {
const focusedClient = await targetClient.focus()
focused = !!focusedClient
} catch {
focused = false
}
if (focused) {
try {
targetClient.postMessage({ type: 'open-topic', topicId, url, notifId, autoLike: isLike })
} catch {
}
return
}
} else {
const wasVisible = targetClient.visibilityState === 'visible'
let raised = false
if (wasVisible) {
try {
raised = !!(await targetClient.focus())
} catch {
raised = false
}
} else {
let focusResolved = false
try {
focusResolved = !!(await targetClient.focus())
} catch {
focusResolved = false
}
if (focusResolved) {
await new Promise((resolve) => setTimeout(resolve, 350))
try {
const recheck = await self.clients.matchAll({
type: 'window',
includeUncontrolled: true,
})
const now = recheck.find((c) => c.id === targetClient.id)
raised = !!now && now.visibilityState === 'visible'
} catch {
raised = true
}
}
}
if (raised) {
try {
targetClient.postMessage({ type: 'open-topic', topicId, url, notifId, autoLike: isLike })
} catch {
}
return
}
}
}
let openedClient = null
try {
openedClient = await self.clients.openWindow(url)
} catch {
}
if (!openedClient && url !== '/' && url !== '') {
try {
openedClient = await self.clients.openWindow('/')
} catch {
}
}
if (openedClient && topicId) {
setTimeout(() => {
try {
openedClient.postMessage({ type: 'open-topic', topicId, url, notifId, autoLike: isLike })
} catch {
}
}, 1500)
} else if (!openedClient && targetClient && topicId) {
try {
targetClient.postMessage({ type: 'open-topic', topicId, url, notifId, autoLike: isLike })
} catch {
}
}
})())
})
self.addEventListener('notificationclose', (event) => {
const notifId = event.notification.data?.notifId
if (notifId) {
fetch('/api/notification/track', {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({
notifId,
action: 'dismiss',
title: event.notification.body || '',
}),
}).catch(() => {})
}
})
