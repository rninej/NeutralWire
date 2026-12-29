#!/usr/bin/env node
/**
 * Build-time static export (Dec 26, 2026 zero-function design).
 * Reads Firebase RTDB with the service account and writes public/data/.
 * Modes: default direct Firebase read; STATIC_SOURCE=live seeds from live
 * endpoints; without credentials existing public/data is kept locally.
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { filterArticlesByFit, FIT_THRESHOLDS } from '../src/lib/story-fit.mjs'
import { HOME_COUNTRY_CODES, ensureHomeRooms } from './home-assets.mjs'
import {
  CATEGORY_ROOM_SLUGS,
  BLINDSPOT_ROOM_SLUG,
  ensureCategoryRoomsFromSnapshot,
} from '../src/lib/category-rooms-core.mjs'

const ROOT = process.cwd()
const OUT = path.join(ROOT, 'public', 'data')

// ── Headline-fit build report ────────────────────────────────────────────
// Every topic goes through filterArticlesByFit() before it is written to
// public/data. Rejected headlines and the reason are kept here and written
// to public/data/grouping-report.json so the grouping can be checked live.
const FIT_TOPIC_STATS = new Map()
const FIT_REJECTED = new Map()
const REASON_TEXT = {
  number_mismatch: 'The headline and story title carry different numbers',
  weak_token_overlap: 'Only weak or common words overlap; no shared named entity or number',
  no_shared_specific_token: 'No shared named entity, number or specific token',
}

function leanCounts(articles) {
  const out = { left: 0, center: 0, right: 0 }
  for (const a of articles || []) {
    if (a?.leaning === 'left') out.left++
    else if (a?.leaning === 'center') out.center++
    else if (a?.leaning === 'right') out.right++
  }
  return out
}

function recordFit(topic, originalArticles, keptArticles, rejected) {
  const topicId = topic?.topicId || ''
  if (topicId && !FIT_TOPIC_STATS.has(topicId)) {
    FIT_TOPIC_STATS.set(topicId, {
      topicId,
      title: topic.title || '',
      before: originalArticles.length,
      after: keptArticles.length,
      beforeLean: leanCounts(originalArticles),
      afterLean: leanCounts(keptArticles),
    })
  }
  for (const row of rejected || []) {
    const a = row.article || {}
    const key = `${topicId}|${a.link || ''}|${a.sourceId || a.sourceName || ''}|${a.title || ''}`
    if (FIT_REJECTED.has(key)) continue
    FIT_REJECTED.set(key, {
      topicId,
      storyTitle: topic?.title || '',
      headline: a.title || '',
      sourceId: a.sourceId || '',
      sourceName: a.sourceName || '',
      link: a.link || '',
      reason: row.reason || row.fit?.reason || '',
      reasonText: REASON_TEXT[row.reason || row.fit?.reason] || 'Headline did not fit the story title',
      jaccard: row.fit?.jaccard ?? 0,
      sharedContent: row.fit?.sharedContent || [],
      sharedEntities: row.fit?.sharedEntities || [],
      sharedWeakEntities: row.fit?.sharedWeakEntities || [],
      sharedNumbers: row.fit?.sharedNumbers || [],
      numberConflict: Boolean(row.fit?.numberConflict),
    })
  }
}
export function resetFitReport() {
  FIT_TOPIC_STATS.clear()
  FIT_REJECTED.clear()
}

export function buildFitReport(storyCount) {
  const before = { stories: 0, articles: 0, left: 0, center: 0, right: 0 }
  const after = { stories: 0, articles: 0, left: 0, center: 0, right: 0 }
  for (const s of FIT_TOPIC_STATS.values()) {
    before.stories++
    after.stories++
    before.articles += s.before
    after.articles += s.after
    before.left += s.beforeLean.left
    before.center += s.beforeLean.center
    before.right += s.beforeLean.right
    after.left += s.afterLean.left
    after.center += s.afterLean.center
    after.right += s.afterLean.right
  }
  const rejected = [...FIT_REJECTED.values()].sort(
    (a, b) => a.topicId.localeCompare(b.topicId) || a.headline.localeCompare(b.headline),
  )
  const rejectedByReason = {}
  for (const r of rejected) {
    rejectedByReason[r.reason] = (rejectedByReason[r.reason] || 0) + 1
  }
  return {
    generatedAt: new Date().toISOString(),
    policy: {
      name: 'headline-fit-v1',
      description:
        'A headline joins a story only when it matches the story title by shared named entities, numbers and specific tokens (or by a kept headline from the same story). Weak/common words cannot carry a headline in alone.',
      thresholds: FIT_THRESHOLDS,
    },
    storyCount,
    storiesChecked: FIT_TOPIC_STATS.size,
    before,
    after,
    rejectedCount: rejected.length,
    rejectedByReason,
    rejected,
  }
}

const STORY_ID_RE = /^[A-Za-z0-9_-]+$/

/**
 * Local/no-credentials fallback: emit a story file for every room topic in
 * the current public/data snapshot that does not have one yet. Keeps the
 * build verifier green without re-downloading the snapshot.
 */
function backfillExistingStoryFiles() {
  const manifestPath = path.join(OUT, 'manifest.json')
  const manifest = fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    : {}
  const storyIds = new Set(
    Array.isArray(manifest.storyIds)
      ? manifest.storyIds.filter((id) => typeof id === 'string' && STORY_ID_RE.test(id))
      : [],
  )
  const existing = new Set()
  const storiesDir = path.join(OUT, 'stories')
  if (fs.existsSync(storiesDir)) {
    for (const name of fs.readdirSync(storiesDir)) {
      if (name.endsWith('.json')) existing.add(name.slice(0, -5))
    }
  }

  const topicSources = []
  const newsDir = path.join(OUT, 'news')
  if (fs.existsSync(newsDir)) {
    for (const name of fs.readdirSync(newsDir)) {
      if (!name.endsWith('.json')) continue
      try {
        const room = JSON.parse(fs.readFileSync(path.join(newsDir, name), 'utf8'))
        if (Array.isArray(room?.topics)) topicSources.push(...room.topics)
      } catch {
        // Ignore a malformed room; the build verifier reports missing stories.
      }
    }
  }
  const topNewsPath = path.join(OUT, 'top-news.json')
  if (fs.existsSync(topNewsPath)) {
    try {
      const topNews = JSON.parse(fs.readFileSync(topNewsPath, 'utf8'))
      if (Array.isArray(topNews?.topics)) topicSources.push(...topNews.topics)
    } catch {
      // Ignore.
    }
  }

  let added = 0
  let manifestChanged = false
  for (const topic of topicSources) {
    const id = topic?.topicId
    if (typeof id !== 'string' || !STORY_ID_RE.test(id)) continue
    if (!storyIds.has(id)) {
      storyIds.add(id)
      manifestChanged = true
    }
    if (existing.has(id)) continue
    write(`stories/${id}.json`, { topic, storedSummary: null })
    existing.add(id)
    added++
  }

  if (added > 0 || manifestChanged) {
    manifest.storyIds = [...storyIds]
    manifest.topicCount = manifest.storyIds.length
    write('manifest.json', manifest)
    console.log(`[static-export] emitted ${added} missing story files from current rooms`)
  }
}

const API = process.env.STATIC_SOURCE === 'live' ? 'https://neutralwire.org' : ''
const DB_URL =
  process.env.FB_DB_URL ||
  'https://neutralwire-aaedf-default-rtdb.europe-west1.firebasedatabase.app'

function write(rel, value) {
  const file = path.join(OUT, rel)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(value))
  return file
}

function normLink(url) {
  if (!url || typeof url !== 'string') return ''
  let u = url.trim()
  u = u.replace(/^https?:\/\//i, '').replace(/^www\./i, '')
  u = u.split('#')[0].split('?')[0].replace(/\/+$/, '')
  return u.toLowerCase()
}
function dedupeArticles(articles) {
  const out = []
  const links = new Set()
  const sourceTitle = new Set()
  for (const a of articles || []) {
    if (!a || typeof a !== 'object') continue
    const link = normLink(a.link || '')
    const st = `${(a.sourceId || a.sourceName || '').toLowerCase()}|${(a.title || '').toLowerCase().replace(/\s+/g, ' ').trim()}`
    if ((link && links.has(link)) || sourceTitle.has(st)) continue
    if (link) links.add(link)
    sourceTitle.add(st)
    out.push(a)
  }
  return out
}
export function dedupeTopic(t) {
  if (!t || typeof t !== 'object') return t
  const deduped = dedupeArticles(t.articles)
  const fitted = filterArticlesByFit(t.title || '', deduped)
  const articles = fitted.articles
  recordFit(t, Array.isArray(t.articles) ? t.articles : [], articles, fitted.rejected)
  const count = articles.length
  let left = 0, center = 0, right = 0
  for (const a of articles) {
    if (a.leaning === 'left') left++
    else if (a.leaning === 'center') center++
    else if (a.leaning === 'right') right++
  }
  return {
    ...t,
    articles,
    coverage: count || t.coverage || 0,
    articleCount: count,
    leanLeft: left,
    leanCenter: center,
    leanRight: right,
  }
}
function dedupeAcrossTopics(allTopics) {
  const ranked = [...allTopics].sort((a, b) => {
    if ((b.coverage || 0) !== (a.coverage || 0)) return (b.coverage || 0) - (a.coverage || 0)
    return (b.latestSeen || 0) - (a.latestSeen || 0)
  })
  const ownerByLink = new Map()
  const kept = new Map()
  for (const t of ranked) {
    if (!t || !t.topicId) continue
    const filtered = (t.articles || []).filter((a) => {
      const l = normLink(a.link || '')
      if (!l) return true
      const owner = ownerByLink.get(l)
      return !owner || owner === t.topicId
    })
    if ((t.articles || []).length > 0 && filtered.length === 0) {
      kept.set(t.topicId, null)
      continue
    }
    for (const a of filtered) {
      const l = normLink(a.link || '')
      if (l && !ownerByLink.has(l)) ownerByLink.set(l, t.topicId)
    }
    kept.set(t.topicId, dedupeTopic({ ...t, articles: filtered }))
  }
  return kept
}

function loadSA() {
  const cands = [process.env.FIREBASE_SERVICE_ACCOUNT, process.env.FIREBASE_SERVICE_ACCOUNT_JSON].filter(Boolean)
  let raw = cands[0] || null
  if (!raw && process.env.FIREBASE_SERVICE_ACCOUNT_BASE64) {
    try { raw = Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64, 'base64').toString('utf8') } catch {}
  }
  if (!raw && process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    try { raw = fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8') } catch {}
  }
  if (!raw) return null
  try {
    const t = raw.trim()
    const j = JSON.parse(t.startsWith('{') ? t : Buffer.from(t, 'base64').toString('utf8'))
    if (j.client_email && j.private_key) {
      j.private_key = j.private_key.replace(/\\n/g, '\n')
      return j
    }
  } catch {}
  return null
}
async function getToken(sa) {
  const b64url = (x) => Buffer.from(x).toString('base64url')
  const now = Math.floor(Date.now() / 1000)
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const payload = b64url(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }))
  const signer = crypto.createSign('RSA-SHA256')
  signer.update(`${header}.${payload}`)
  const sig = signer.sign(sa.private_key).toString('base64url')
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${payload}.${sig}`,
    }),
  })
  if (!res.ok) throw new Error(`token ${res.status}: ${await res.text()}`)
  return (await res.json()).access_token
}
async function fbRead(token, p) {
  const [pth, q] = p.split('?')
  const url = `${DB_URL}/${pth.replace(/^\/+/, '')}.json${q ? `?${q}` : ''}`
  const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`read ${p} ${res.status}: ${(await res.text()).slice(0, 200)}`)
  return res.json()
}

async function liveJson(pathname) {
  const base = API || 'https://neutralwire.org'
  const res = await fetch(`${base}${pathname}`, { headers: { 'user-agent': 'NeutralWire static export' } })
  if (!res.ok) return null
  return res.json().catch(() => null)
}
const COUNTRIES = HOME_COUNTRY_CODES

function readSnapshotTopicsFromDisk() {
  const storiesDir = path.join(OUT, 'stories')
  if (!fs.existsSync(storiesDir)) return []
  const stories = []
  for (const name of fs.readdirSync(storiesDir)) {
    if (!name.endsWith('.json')) continue
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(storiesDir, name), 'utf8'))
      if (raw && typeof raw === 'object') stories.push(raw)
    } catch {
      // Ignore one malformed file; the build verifier reports it.
    }
  }
  return stories
}

function repairExistingCategoryRooms() {
  const stories = readSnapshotTopicsFromDisk()
  if (stories.length === 0) return
  const rooms = {}
  const newsDir = path.join(OUT, 'news')
  if (fs.existsSync(newsDir)) {
    for (const name of fs.readdirSync(newsDir)) {
      if (!name.endsWith('.json')) continue
      try {
        const room = JSON.parse(fs.readFileSync(path.join(newsDir, name), 'utf8'))
        if (room && typeof room === 'object') rooms[name.slice(0, -5)] = room
      } catch {
        // Ignore; the room will be rebuilt if it is a category room.
      }
    }
  }
  const { rooms: repairedRooms, repaired } = ensureCategoryRoomsFromSnapshot(rooms, stories)
  const keys = [...new Set([...CATEGORY_ROOM_SLUGS, BLINDSPOT_ROOM_SLUG])]
  let written = 0
  for (const key of keys) {
    const beforeText = rooms[key] ? JSON.stringify(rooms[key]) : ''
    const afterText = JSON.stringify(repairedRooms[key])
    if (beforeText !== afterText) {
      write(`news/${key}.json`, repairedRooms[key])
      written++
    }
  }
  if (repaired.length > 0 || written > 0) {
    console.log(
      `[static-export] repaired category rooms from snapshot: ${repaired.join(', ') || 'none'}; wrote ${written} room file(s)`,
    )
  }
}

async function buildFromLive() {
  const rooms = {}
  const categories = ['top', 'world', 'politics', 'business', 'technology', 'science', 'health', 'sports']
  for (const cat of categories) {
    const j = await liveJson(`/api/news?category=${cat}&limit=40&minCoverage=1`)
    if (j?.topics) rooms[cat] = j
  }
  for (const cc of COUNTRIES) {
    for (const cat of ['relevant', 'mycountry']) {
      const j = await liveJson(`/api/news?category=${cat}&limit=40&minCoverage=1&country=${cc}`)
      if (j?.topics?.length) rooms[`${cat}__${cc}`] = j
    }
  }
  const allTopics = Object.values(rooms).flatMap((r) => r.topics || [])
  const kept = dedupeAcrossTopics(allTopics)
  const ids = [...new Set([...kept.values()].filter(Boolean).map((t) => t.topicId))]
  const stories = {}
  for (let i = 0; i < ids.length; i += 8) {
    await Promise.all(ids.slice(i, i + 8).map(async (id) => {
      const j = await liveJson(`/api/topic/${id}`)
      if (j?.topic) stories[id] = { topic: dedupeTopic(j.topic), storedSummary: null }
    }))
  }
  const flags = await liveJson('/api/flags').catch(() => null)
  return { rooms, kept, stories, flags: flags || {}, archive: {} }
}

async function buildFromFirebase(token) {
  const [newsCache, summaries, featureFlags] = await Promise.all([
    fbRead(token, 'newsCache').catch((e) => { console.warn('[static-export] newsCache:', e.message); return {} }),
    fbRead(token, 'summaries').catch(() => ({})),
    fbRead(token, 'featureFlags').catch(() => ({})),
  ])
  const rooms = {}
  for (const [key, payload] of Object.entries(newsCache || {})) {
    if (!payload || !Array.isArray(payload.topics)) continue
    const [cat, country] = key.split('__')
    rooms[key] = {
      category: cat,
      country: country || '',
      countryName: country || '',
      topics: payload.topics,
      cached: true,
      fresh: true,
      refreshing: false,
      sourceCount: payload.sourceCount ?? 0,
      articleCount: payload.articleCount ?? payload.topics.length,
      fetchedAt: new Date(payload.updatedAt || Date.now()).toISOString(),
      updatedAt: payload.updatedAt || Date.now(),
    }
  }
  const allTopics = Object.values(rooms).flatMap((r) => r.topics || [])
  const kept = dedupeAcrossTopics(allTopics)
  const stories = {}
  const ids = new Set()
  for (const t of kept.values()) {
    if (t) ids.add(t.topicId)
  }
  // Archive can be very large: read only the id index (shallow), then fetch
  // the individual archived topics that are not already in a live room.
  // Bounded so the build stays fast and never downloads the whole archive.
  const MAX_STORIES = 2000 // matches generateStaticParams cap in story/[id]/page.tsx
  const archiveIds = await fbRead(token, 'archive?shallow=true').catch((e) => {
    console.warn('[static-export] archive index:', e.message)
    return {}
  })
  const extraIds = Object.keys(archiveIds || {})
    .filter((id) => !ids.has(id))
    .slice(0, Math.max(0, MAX_STORIES - ids.size))
  for (let i = 0; i < extraIds.length; i += 20) {
    await Promise.all(extraIds.slice(i, i + 20).map(async (id) => {
      const raw = await fbRead(token, `archive/${id}`).catch(() => null)
      if (!raw || typeof raw !== 'object') return
      const t = raw.topic || raw
      if (t && t.topicId && t.title) {
        kept.set(id, dedupeTopic(t))
        ids.add(id)
      }
    }))
  }
  for (const id of ids) {
    const t = kept.get(id)
    if (!t) continue
    let storedSummary = null
    const s = summaries?.[id]
    const text = typeof s === 'string' ? s : s?.summary
    if (text && typeof text === 'string') storedSummary = text
    stories[id] = { topic: dedupeTopic(t), storedSummary }
  }
  return { rooms, kept, stories, flags: featureFlags || {}, archive: {} }
}

function applyKept(rooms, kept) {
  const out = {}
  for (const [key, room] of Object.entries(rooms)) {
    const topics = []
    for (const t of room.topics || []) {
      const k = kept.get(t.topicId)
      if (k) topics.push(k)
    }
    out[key] = { ...room, topics, articleCount: topics.length }
  }
  return out
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true })
  let data
  if (API) {
    console.log('[static-export] seeding from live endpoints')
    data = await buildFromLive()
  } else {
    const sa = loadSA()
    if (!sa) {
      if (fs.existsSync(path.join(OUT, 'manifest.json')) && !process.env.CI) {
        console.log('[static-export] no credentials locally — keeping existing public/data')
        backfillExistingStoryFiles()
        repairExistingCategoryRooms()
        return
      }
      console.log('[static-export] no Firebase credentials — seeding from live endpoints')
      data = await buildFromLive()
    } else {
      console.log('[static-export] reading Firebase directly')
      try {
        const token = await getToken(sa)
        data = await buildFromFirebase(token)
      } catch (err) {
        console.warn('[static-export] Firebase export failed, seeding from live endpoints:', err?.message || err)
        data = await buildFromLive()
      }
      if (!data || Object.keys(data.stories || {}).length === 0) {
        console.warn('[static-export] Firebase export empty — seeding from live endpoints')
        data = await buildFromLive()
      }
    }
  }
  const sourceRoomKeys = new Set(Object.keys(data.rooms || {}))
  const rooms = applyKept(ensureHomeRooms(data.rooms), data.kept)
  const prepared = ensureCategoryRoomsFromSnapshot(rooms, data.stories || {})
  const finalRooms = prepared.rooms
  if (prepared.repaired.length > 0) {
    console.log(`[static-export] filled category rooms from snapshot: ${prepared.repaired.join(', ')}`)
  }
  const roomKeys = Object.keys(finalRooms)
  const addedFallbackRooms = roomKeys.filter((key) => !sourceRoomKeys.has(key))
  if (addedFallbackRooms.length > 0) {
    console.log(`[static-export] added ${addedFallbackRooms.length} fallback room files: ${addedFallbackRooms.join(', ')}`)
  }
  // Every story in the current rooms must have its own on-demand file, even
  // when the archive feed did not include it. Keep one file per snapshot topic.
  if (!data.stories || typeof data.stories !== 'object') data.stories = {}
  for (const room of Object.values(finalRooms)) {
    for (const t of room.topics || []) {
      const id = t?.topicId
      if (typeof id !== 'string' || !STORY_ID_RE.test(id)) continue
      if (!data.stories[id]) {
        data.stories[id] = { topic: t, storedSummary: null }
      }
    }
  }
  for (const [key, room] of Object.entries(finalRooms)) write(`news/${key}.json`, room)
  for (const [id, story] of Object.entries(data.stories)) write(`stories/${id}.json`, story)

  const f = data.flags || {}
  const NAV = ['cards', 'classic', 'tabs', 'tiles', 'sheet', 'dock', 'maxipills', 'headerdock', 'tabsarrow', 'cardsarrow']
  const POP = ['smart', 'smart-firstvisit', 'firstvisit', 'off', 'classic']
  const strOf = (v) => (typeof v === 'string' ? v : '')
  const boolOf = (v, dflt = true) => (v === false || v === 'false' ? false : v === true || v === 'true' ? true : dflt)
  const flags = {
    initialSubtopicNav: NAV.includes(strOf(f.subtopicNav)) ? f.subtopicNav : 'cards',
    popupSystem: POP.includes(strOf(f.popupSystem)) ? f.popupSystem : 'smart',
    videoWatch: boolOf(f.videoWatch, true),
    videoPreview: boolOf(f.videoPreview, false),
    meshRelay: boolOf(f.meshRelay, true),
    userCron: boolOf(f.userCron, true),
    notifRaiseFix: boolOf(f.notifRaiseFix, true),
    smartPersonalization: boolOf(f.smartPersonalization, true),
  }
  write('flags.json', flags)

  const CACHE_CATS = ['top', 'world', 'politics', 'business', 'technology', 'science', 'health', 'sports']
  const topPaths = [...CACHE_CATS, 'relevant__GB', 'mycountry__GB', 'relevant__US', 'mycountry__US', 'relevant__IN', 'mycountry__IN']
  const seenIds = new Set()
  const seenTitles = new Set()
  const merged = []
  for (const k of topPaths) {
    for (const t of finalRooms[k]?.topics || []) {
      if (!t || seenIds.has(t.topicId)) continue
      const nt = (t.title || '').toLowerCase().replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim()
      if (nt && seenTitles.has(nt)) continue
      seenIds.add(t.topicId)
      if (nt) seenTitles.add(nt)
      merged.push(t)
    }
  }
  merged.sort((a, b) => (b.coverage || 0) - (a.coverage || 0) || (b.latestSeen || 0) - (a.latestSeen || 0))
  const top = merged.slice(0, 50)
  write('top-news.json', { topics: top, total: top.length, fetchedAt: new Date().toISOString() })

  const archiveIds = Object.keys(data.stories)
  write('manifest.json', {
    updatedAt: new Date().toISOString(),
    roomKeys,
    storyIds: archiveIds,
    topicCount: archiveIds.length,
    source: API ? 'live' : 'firebase',
  })

  // Headline-fit report: story count, outlet split and every rejected
  // headline with its reason. Written to /data/grouping-report.json.
  const report = buildFitReport(archiveIds.length)
  write('grouping-report.json', report)
  const { before, after } = report
  console.log(
    `[static-export] wrote ${roomKeys.length} rooms, ${archiveIds.length} stories; headline fit dropped ${before.articles - after.articles}/${before.articles} headlines`,
  )
  console.log(
    `[static-export] outlet split: left ${before.left}->${after.left}, center ${before.center}->${after.center}, right ${before.right}->${after.right}`,
  )
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('[static-export] failed:', err)
    process.exit(1)
  })
}
