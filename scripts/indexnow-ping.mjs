#!/usr/bin/env node
/**
 * IndexNow ping for NeutralWire.
 *
 * Runs ONLY in GitHub Actions (refresh workflow) or by hand. It never runs
 * on Vercel and costs nothing on the site itself: no server function, no
 * API route, no request-time work.
 *
 * What it does:
 *   1. Finds the IndexNow key file in public/ (<32 hex chars>.txt).
 *   2. Works out which URLs changed between two git commits: new or updated
 *      story snapshots under public/data/stories/<id>.json, story ids added
 *      to public/data/manifest.json, and the two landing pages when their
 *      source changes.
 *   3. POSTs { host, key, keyLocation, urlList } to api.indexnow.org.
 *      HTTP 200 or 202 means accepted.
 *
 * Usage:
 *   node scripts/indexnow-ping.mjs                 # diff HEAD~1..HEAD
 *   node scripts/indexnow-ping.mjs --since <ref>   # diff <ref>..HEAD
 *   node scripts/indexnow-ping.mjs --dry-run       # print URLs, no POST
 *   node scripts/indexnow-ping.mjs --urls <a,b,c>  # explicit URLs (manual)
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const ROOT = process.cwd()
const HOST = 'neutralwire.org'
const ORIGIN = `https://${HOST}`
const ENDPOINT = 'https://api.indexnow.org/indexnow'
const MAX_URLS = 10000
const KEY_RE = /^[0-9a-f]{32}\.txt$/
const LANDING_PAGES = [
  ['src/app/free-ground-news-alternative/', '/free-ground-news-alternative'],
  ['src/app/compare-left-centre-right-news/', '/compare-left-centre-right-news'],
]

function arg(name, fallback) {
  const i = process.argv.indexOf(name)
  if (i === -1) return fallback
  const next = process.argv[i + 1]
  return next && !next.startsWith('--') ? next : true
}

function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' })
}

function runGit(args) {
  try {
    return git(args)
  } catch {
    return ''
  }
}

function findKey() {
  const fromEnv = process.env.INDEXNOW_KEY
  if (fromEnv) return fromEnv.trim()
  const dir = path.join(ROOT, 'public')
  const matches = fs.readdirSync(dir).filter((f) => KEY_RE.test(f))
  if (matches.length !== 1) {
    throw new Error(`expected exactly one IndexNow key file (public/<32 hex>.txt), found ${matches.length}`)
  }
  const file = matches[0]
  const value = fs.readFileSync(path.join(dir, file), 'utf8').trim()
  if (value !== file.replace(/\.txt$/, '')) {
    throw new Error(`IndexNow key file ${file} must contain only its own key`)
  }
  return value
}

function urlForPath(file) {
  for (const [prefix, pathname] of LANDING_PAGES) {
    if (file.startsWith(prefix)) return `${ORIGIN}${pathname}`
  }
  const story = /^public\/data\/stories\/(.+)\.json$/.exec(file)
  if (story) return `${ORIGIN}/story/${encodeURIComponent(story[1])}`
  return null
}

function manifestIds(ref) {
  const raw = runGit(['show', `${ref}:public/data/manifest.json`])
  if (!raw) return []
  try {
    const ids = JSON.parse(raw).storyIds
    return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string' && id) : []
  } catch {
    return []
  }
}

function changedUrls(since) {
  const urls = new Set()
  const nameStatus = git([
    'diff',
    '--name-status',
    '--diff-filter=AM',
    since,
    'HEAD',
    '--',
    'public/data/stories',
    'public/data/manifest.json',
    'src/app/free-ground-news-alternative',
    'src/app/compare-left-centre-right-news',
  ])
  for (const line of nameStatus.split('\n')) {
    const file = line.split('\t').pop()?.trim()
    if (!file) continue
    const url = urlForPath(file)
    if (url) urls.add(url)
  }
  // New story ids in the manifest (covers a manifest-only change).
  const before = new Set(manifestIds(since))
  for (const id of manifestIds('HEAD')) {
    if (!before.has(id)) urls.add(`${ORIGIN}/story/${encodeURIComponent(id)}`)
  }
  return [...urls]
}

async function main() {
  const dryRun = Boolean(arg('--dry-run', false))
  const explicit = arg('--urls', '')
  const since = arg('--since', 'HEAD~1')

  let urls
  if (typeof explicit === 'string' && explicit.length > 0) {
    urls = explicit
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean)
      .map((u) => (u.startsWith('http') ? u : `${ORIGIN}${u.startsWith('/') ? '' : '/'}${u}`))
  } else {
    urls = changedUrls(since)
  }
  urls = [...new Set(urls)]
  if (urls.length > MAX_URLS) {
    console.warn(`[indexnow] ${urls.length} URLs changed; keeping the first ${MAX_URLS}`)
    urls = urls.slice(0, MAX_URLS)
  }
  if (urls.length === 0) {
    console.log(`[indexnow] no changed URLs since ${since} — nothing to send`)
    return
  }

  const key = findKey()
  const keyLocation = `${ORIGIN}/${key}.txt`
  const payload = { host: HOST, key, keyLocation, urlList: urls }

  if (dryRun) {
    console.log(`[indexnow] dry run: would send ${urls.length} URL(s)`)
    for (const u of urls) console.log(`  ${u}`)
    return
  }

  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30000),
  })
  console.log(`[indexnow] POST ${ENDPOINT} → HTTP ${res.status} (${urls.length} URLs)`)
  if (res.status !== 200 && res.status !== 202) {
    const body = await res.text().catch(() => '')
    console.error(`[indexnow] not accepted: ${body.slice(0, 300)}`)
    process.exit(1)
  }
}

main().catch((err) => {
  console.error('[indexnow] failed:', err?.message || err)
  process.exit(1)
})
