#!/usr/bin/env node
/**
 * Ping IndexNow with story URLs changed by the 3-hour refresh, without
 * committing public/data to git (the data directory is build-only).
 *
 * The workflow snapshots the previous manifest + story file hashes to
 * /tmp/nw-indexnow before refreshing; this script compares them with the
 * current public/data snapshot and calls indexnow-ping.mjs --urls.
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'

const ROOT = process.cwd()
const ORIGIN = 'https://neutralwire.org'
const DATA = path.join(ROOT, 'public', 'data')
const maxUrls = 10000

function arg(name) {
  const i = process.argv.indexOf(name)
  return i !== -1 ? process.argv[i + 1] : ''
}

function sha1(file) {
  return crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex')
}

function manifestIds(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    return Array.isArray(parsed.storyIds) ? parsed.storyIds.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}

const beforeDir = arg('--before-dir') || '/tmp/nw-indexnow'
const beforeManifest = path.join(beforeDir, 'manifest.before.json')
const beforeHashes = path.join(beforeDir, 'stories.before.sha1')
if (!fs.existsSync(beforeManifest) && !fs.existsSync(beforeHashes)) {
  console.log('[indexnow] no previous snapshot — skipping first-run ping')
  process.exit(0)
}

const urls = new Set()
const oldIds = new Set(manifestIds(beforeManifest))
for (const id of manifestIds(path.join(DATA, 'manifest.json'))) {
  if (!oldIds.has(id)) urls.add(`${ORIGIN}/story/${encodeURIComponent(id)}`)
}

const oldHashes = new Map()
if (fs.existsSync(beforeHashes)) {
  for (const line of fs.readFileSync(beforeHashes, 'utf8').split('\n')) {
    const match = /^([0-9a-f]{40})\s+(.+)$/.exec(line.trim())
    if (!match) continue
    const file = match[2].replace(/^.*public\/data\/stories\//, '')
    oldHashes.set(file, match[1])
  }
}

const storiesDir = path.join(DATA, 'stories')
if (fs.existsSync(storiesDir)) {
  for (const name of fs.readdirSync(storiesDir)) {
    if (!name.endsWith('.json')) continue
    const file = path.join(storiesDir, name)
    const old = oldHashes.get(name)
    if (old && old !== sha1(file)) {
      urls.add(`${ORIGIN}/story/${encodeURIComponent(name.replace(/\.json$/, ''))}`)
    }
  }
}

// Compare pages are static output from the same snapshot. Add the compare
// index and every built pair page so a new or changed pair is pinged after
// each refresh. The ping step runs after build:pages, so out/ exists here.
const compareDir = path.join(ROOT, 'out', 'compare')
if (fs.existsSync(path.join(compareDir, 'index.html'))) {
  urls.add(`${ORIGIN}/compare`)
}
if (fs.existsSync(compareDir)) {
  for (const entry of fs.readdirSync(compareDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    if (!fs.existsSync(path.join(compareDir, entry.name, 'index.html'))) continue
    urls.add(`${ORIGIN}/compare/${encodeURIComponent(entry.name)}`)
  }
}

// Daily coverage reports are also static output. Add the /reports archive and
// every built day page so a new day is pinged after each refresh.
const reportsDir = path.join(ROOT, 'out', 'reports')
if (fs.existsSync(path.join(reportsDir, 'index.html'))) {
  urls.add(`${ORIGIN}/reports`)
}
if (fs.existsSync(reportsDir)) {
  for (const entry of fs.readdirSync(reportsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.name)) continue
    if (!fs.existsSync(path.join(reportsDir, entry.name, 'index.html'))) continue
    urls.add(`${ORIGIN}/reports/${entry.name}`)
  }
}

// Weekly reports are static output too. Add /week, every built ISO-week page
// and every weekly feed file so new weeks are pinged after each refresh.
const weekDir = path.join(ROOT, 'out', 'week')
if (fs.existsSync(path.join(weekDir, 'index.html'))) {
  urls.add(`${ORIGIN}/week`)
}
if (fs.existsSync(weekDir)) {
  for (const entry of fs.readdirSync(weekDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^\d{4}-W\d{2}$/.test(entry.name)) continue
    if (!fs.existsSync(path.join(weekDir, entry.name, 'index.html'))) continue
    urls.add(`${ORIGIN}/week/${entry.name}`)
  }
}

// Dated archive pages and outlet pages are static output too. Add the date
// archive index, every dated day, every outlet page and its paginated list.
const dateDir = path.join(ROOT, 'out', 'date')
if (fs.existsSync(path.join(dateDir, 'index.html'))) {
  urls.add(`${ORIGIN}/date`)
}
if (fs.existsSync(dateDir)) {
  for (const entry of fs.readdirSync(dateDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.name)) continue
    if (!fs.existsSync(path.join(dateDir, entry.name, 'index.html'))) continue
    urls.add(`${ORIGIN}/date/${entry.name}`)
  }
}
const outletDir = path.join(ROOT, 'out', 'outlet')
if (fs.existsSync(outletDir)) {
  for (const entry of fs.readdirSync(outletDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const slug = entry.name
    if (fs.existsSync(path.join(outletDir, slug, 'index.html'))) {
      urls.add(`${ORIGIN}/outlet/${encodeURIComponent(slug)}`)
    }
    const pageDir = path.join(outletDir, slug, 'page')
    if (!fs.existsSync(pageDir)) continue
    for (const pageEntry of fs.readdirSync(pageDir, { withFileTypes: true })) {
      if (!pageEntry.isDirectory() || !/^\d+$/.test(pageEntry.name)) continue
      if (!fs.existsSync(path.join(pageDir, pageEntry.name, 'index.html'))) continue
      urls.add(`${ORIGIN}/outlet/${encodeURIComponent(slug)}/page/${pageEntry.name}`)
    }
  }
}

// Static RSS feeds and the /feeds/ index. Add the index and every exported
// XML feed so feed readers and crawlers see new or refreshed feeds.
const feedsIndex = path.join(ROOT, 'out', 'feeds', 'index.html')
if (fs.existsSync(feedsIndex)) {
  urls.add(`${ORIGIN}/feeds`)
}
const opmlFeed = path.join(ROOT, 'out', 'feeds', 'neutralwire.opml')
if (fs.existsSync(opmlFeed)) {
  urls.add(`${ORIGIN}/feeds/neutralwire.opml`)
}
function addFeedXmlFiles(dir, prefix) {
  if (!fs.existsSync(dir)) return
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isFile() && entry.name.endsWith('.xml')) {
      urls.add(`${ORIGIN}${prefix}/${encodeURIComponent(entry.name)}`)
    } else if (entry.isDirectory()) {
      if (entry.name.endsWith('.xml') && fs.existsSync(path.join(full, 'index.html'))) {
        urls.add(`${ORIGIN}${prefix}/${encodeURIComponent(entry.name)}`)
      } else {
        addFeedXmlFiles(full, `${prefix}/${encodeURIComponent(entry.name)}`)
      }
    }
  }
}
addFeedXmlFiles(path.join(ROOT, 'out', 'feed', 'outlet'), '/feed/outlet')
addFeedXmlFiles(path.join(ROOT, 'out', 'feed', 'compare'), '/feed/compare')
addFeedXmlFiles(path.join(ROOT, 'out', 'feed', 'date'), '/feed/date')
addFeedXmlFiles(path.join(ROOT, 'out', 'feed', 'week'), '/feed/week')
addFeedXmlFiles(path.join(ROOT, 'out', 'feed', 'country'), '/feed/country')

// The method page explains the one lean-split rule used on every page.
if (fs.existsSync(path.join(ROOT, 'out', 'method', 'index.html'))) {
  urls.add(`${ORIGIN}/method`)
}

// The citation page and the two LLM guide files are static output too.
for (const [rel, pathname] of [
  ['out/cite/index.html', '/cite'],
  ['out/llms.txt', '/llms.txt'],
  ['out/llms-full.txt', '/llms-full.txt'],
]) {
  if (fs.existsSync(path.join(ROOT, rel))) urls.add(`${ORIGIN}${pathname}`)
}

// Country and topic hubs are static output. Add both indexes and every hub
// page so a new or changed hub is pinged after each refresh.
for (const [dirName, indexName, prefix] of [
  ['country', 'countries', '/country'],
  ['topic', 'topics', '/topic'],
]) {
  if (fs.existsSync(path.join(ROOT, 'out', indexName, 'index.html'))) {
    urls.add(`${ORIGIN}/${indexName}`)
  }
  const hubDir = path.join(ROOT, 'out', dirName)
  if (!fs.existsSync(hubDir)) continue
  for (const entry of fs.readdirSync(hubDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    if (!fs.existsSync(path.join(hubDir, entry.name, 'index.html'))) continue
    urls.add(`${ORIGIN}${prefix}/${encodeURIComponent(entry.name)}`)
  }
}

const list = [...urls].slice(0, maxUrls)
if (list.length === 0) {
  console.log('[indexnow] no changed story, compare, report or feed URLs')
  process.exit(0)
}
console.log(`[indexnow] pinging ${list.length} changed story/compare/report/week/hub/feed URL(s)`)
const result = spawnSync('node', ['scripts/indexnow-ping.mjs', '--urls', list.join(',')], {
  cwd: ROOT,
  stdio: 'inherit',
})
process.exit(result.status ?? 1)
