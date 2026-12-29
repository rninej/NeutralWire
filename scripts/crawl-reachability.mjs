#!/usr/bin/env node
/**
 * Crawl the built static site from the home page and prove how many clicks
 * each page (and every story page) takes to reach.
 *
 * Usage: node scripts/crawl-reachability.mjs [--out out] [--max-depth 3]
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
function arg(name, fallback = '') {
  const i = process.argv.indexOf(name)
  return i !== -1 ? process.argv[i + 1] : fallback
}
const OUT = path.resolve(ROOT, arg('--out', 'out'))
const MAX_DEPTH = Math.max(0, Number(arg('--max-depth', '3')) || 3)
const ORIGIN = 'https://neutralwire.org'

function htmlFileForPath(pathname) {
  let p = pathname.replace(/^\/+/, '')
  if (p === '') return 'index.html'
  if (p.endsWith('.html') && fs.existsSync(path.join(OUT, p))) return p
  const noSlash = p.replace(/\/+$/, '')
  const candidates = [
    `${noSlash}/index.html`,
    `${noSlash}.html`,
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(OUT, candidate))) return candidate
  }
  return null
}

function extractLinks(html) {
  const links = []
  const re = /<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi
  let match
  while ((match = re.exec(html))) {
    const raw = (match[1] ?? match[2] ?? '').trim()
    if (raw) links.push(raw.replace(/&amp;/g, '&'))
  }
  return links
}

function resolveInternal(href, currentPath) {
  if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) return null
  let parsed
  try {
    parsed = new URL(href, `${ORIGIN}${currentPath}`)
  } catch {
    return null
  }
  if (parsed.origin !== ORIGIN) return null
  return parsed.pathname + parsed.search
}

const startRel = 'index.html'
if (!fs.existsSync(path.join(OUT, startRel))) {
  console.error('[crawl] out/index.html is missing; run build:pages first')
  process.exit(1)
}

const depths = new Map([[startRel, 0]])
const queue = [{ rel: startRel, depth: 0 }]
const depthCounts = {}

while (queue.length > 0) {
  const { rel, depth } = queue.shift()
  depthCounts[depth] = (depthCounts[depth] || 0) + 1
  if (depth >= MAX_DEPTH) continue
  const html = fs.readFileSync(path.join(OUT, rel), 'utf8')
  const currentPath = `/${rel.replace(/index\.html$/, '')}`
  for (const href of extractLinks(html)) {
    const target = resolveInternal(href, currentPath)
    if (!target) continue
    const pathname = target.split('?')[0].split('#')[0]
    const nextRel = htmlFileForPath(pathname)
    if (!nextRel || depths.has(nextRel)) continue
    // Skip the redirect stub and non-content pages.
    if (nextRel === 'search/index.html') continue
    depths.set(nextRel, depth + 1)
    queue.push({ rel: nextRel, depth: depth + 1 })
  }
}

const storyDir = path.join(OUT, 'story')
const storyIds = fs.existsSync(storyDir)
  ? fs
      .readdirSync(storyDir, { withFileTypes: true })
      .filter(
        (entry) =>
          entry.isDirectory() &&
          fs.existsSync(path.join(storyDir, entry.name, 'index.html')),
      )
      .map((entry) => entry.name)
  : []

const storyDepths = {}
const unreached = []
let maxStoryDepth = 0
for (const id of storyIds) {
  const rel = `story/${id}/index.html`
  const depth = depths.get(rel)
  if (depth === undefined) {
    unreached.push(id)
    continue
  }
  if (depth > maxStoryDepth) maxStoryDepth = depth
  storyDepths[depth] = (storyDepths[depth] || 0) + 1
}

const sortedDepthCounts = {}
for (let d = 0; d <= MAX_DEPTH; d++) sortedDepthCounts[d] = depthCounts[d] || 0
const maxCrawledDepth = Math.max(...[...depths.values()])
const summary = {
  start: '/',
  maxDepthCrawled: Math.max(maxCrawledDepth, 0),
  pagesAtDepth: sortedDepthCounts,
  totalPagesReached: depths.size,
  storyPages: storyIds.length,
  storyPagesAtDepth: storyDepths,
  maxStoryDepth,
  unreachedStoryPages: unreached.length,
}

console.log(`[crawl] crawled ${depths.size} HTML pages up to depth ${MAX_DEPTH}`)
console.log(`[crawl] pages at each depth: ${JSON.stringify(sortedDepthCounts)}`)
console.log(
  `[crawl] story pages: ${storyIds.length - unreached.length}/${storyIds.length} reached, max story depth ${maxStoryDepth}, story depth counts ${JSON.stringify(storyDepths)}`,
)
if (unreached.length > 0) {
  console.error(
    `[crawl] ${unreached.length} story pages not reached within ${MAX_DEPTH} clicks: ${unreached.slice(0, 5).join(', ')}`,
  )
}
console.log(JSON.stringify(summary, null, 2))
process.exit(unreached.length === 0 && maxStoryDepth <= 3 ? 0 : 1)
