#!/usr/bin/env node
/**
 * Build the fully static GitHub Pages artifact in out/.
 *
 * The normal app has server-only API routes and a dynamic /share page for
 * Vercel. For Pages we temporarily swap those out for static snapshot
 * replacements (scripts/static-pages/), build with Next's static export,
 * then restore the original source tree. The output is post-processed for
 * GitHub Pages:
 *  - deletes Next's RSC .txt payloads (they duplicate ~half of every page
 *    and push 2000 story pages past the 1 GB Pages site limit),
 *  - renames embed story files to .html so Pages serves them as HTML,
 *  - adds /search redirect and .nojekyll.
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { stripNextRuntime, isStaticContentPage } from './static-page-transform.mjs'
import {
  collectSnapshotStoryIds,
  verifyHomeCategoryRooms,
  verifyHomeExportAssets,
  verifyStoryExportAssets,
} from './home-assets.mjs'
import { verifyExtensionExportAssets } from './extension-assets.mjs'
import { writeLlmsFiles } from './build-llms.mjs'
import { validateRssXml, validateOpmlCatalog } from '../src/lib/feeds-core.mjs'
import { auditPageHtml } from '../src/lib/a11y-audit.mjs'
import { checkSiteLinks } from './check-links.mjs'

const ROOT = process.cwd()
const BUILD_STARTED_AT = Date.now()
const SRC_APP = path.join(ROOT, 'src', 'app')
const PAGES_SRC = path.join(ROOT, 'scripts', 'static-pages')
const OUT = path.join(ROOT, 'out')
const STASH = path.join(ROOT, '.pages-build-stash')
const MAX_PAGES_BYTES = 1024 * 1024 * 1024

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true })
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name)
    const to = path.join(dest, entry.name)
    if (entry.isDirectory()) copyDir(from, to)
    else fs.copyFileSync(from, to)
  }
}

function removeEmptyDirs(dir) {
  if (!fs.existsSync(dir)) return
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const child = path.join(dir, entry.name)
    removeEmptyDirs(child)
    if (fs.readdirSync(child).length === 0) fs.rmdirSync(child)
  }
}

function walkFiles(dir, rel = '', out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const childRel = rel ? `${rel}/${entry.name}` : entry.name
    const child = path.join(dir, entry.name)
    if (entry.isDirectory()) walkFiles(child, childRel, out)
    else out.push({ rel: childRel, full: child, size: entry.isFile() ? fs.statSync(child).size : 0 })
  }
  return out
}

function postprocess() {
  if (!fs.existsSync(OUT)) throw new Error('next build did not create out/')

  // Remove RSC text payloads, keeping public .txt files (robots, IndexNow key).
  const files = walkFiles(OUT)
  for (const f of files) {
    if (!f.rel.endsWith('.txt')) continue
    const publicCopy = path.join(ROOT, 'public', f.rel)
    if (!fs.existsSync(publicCopy)) fs.rmSync(f.full, { force: true })
  }
  removeEmptyDirs(OUT)

  // Route handlers at /embed/story/[id] and /embed/compare/[pair] are emitted
  // without an extension. GitHub Pages maps clean URLs to .html files, so give
  // them that extension.
  for (const embedDir of [
    path.join(OUT, 'embed', 'story'),
    path.join(OUT, 'embed', 'compare'),
  ]) {
    if (!fs.existsSync(embedDir)) continue
    for (const entry of fs.readdirSync(embedDir, { withFileTypes: true })) {
      if (!entry.isFile() || entry.name.endsWith('.html')) continue
      const from = path.join(embedDir, entry.name)
      fs.renameSync(from, `${from}.html`)
    }
  }

  // Legacy /search links redirect to the home page, preserving the query.
  const searchDir = path.join(OUT, 'search')
  fs.mkdirSync(searchDir, { recursive: true })
  fs.writeFileSync(
    path.join(searchDir, 'index.html'),
    '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex">' +
      '<title>NeutralWire</title><script>location.replace("/"+location.search+location.hash)</script>' +
      '<p><a href="/">Continue to NeutralWire</a></p>\n',
  )

  // Do not let GitHub Pages run Jekyll over _next/.
  fs.writeFileSync(path.join(OUT, '.nojekyll'), '')

  // Slim the exported room JSON files the home page loads: strip per-topic
  // articles arrays so every feed file is well under 100 KB. Per-story
  // articles stay available in /data/stories/<id>.json for detail opens.
  const outNewsDir = path.join(OUT, 'data', 'news')
  if (fs.existsSync(outNewsDir)) {
    let slimmed = 0
    for (const entry of fs.readdirSync(outNewsDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue
      const file = path.join(outNewsDir, entry.name)
      try {
        const room = JSON.parse(fs.readFileSync(file, 'utf8'))
        if (!room || typeof room !== 'object') continue
        const slim = {
          ...room,
          topics: (Array.isArray(room.topics) ? room.topics : []).map((topic) => {
            if (!topic || typeof topic !== 'object') return topic
            const { articles: _articles, ...rest } = topic
            // Keep articles as an empty array so every client render path can
            // iterate it safely. Full articles stay in /data/stories/<id>.json.
            return { ...rest, articles: [] }
          }),
        }
        fs.writeFileSync(file, JSON.stringify(slim))
        slimmed++
      } catch {
        // Leave one malformed room unchanged; the other files still shrink.
      }
    }
    console.log(`[pages-build] slimmed ${slimmed} home room JSON files`)
  }

  // Point every exported HTML page's manifest link at /manifest.webmanifest.
  // Story and outlet pages are fully server-rendered with no interactive app,
  // so strip Next's hydration/RSC runtime from them (keeps CSS + inline copy).
  for (const f of walkFiles(OUT)) {
    if (!f.rel.endsWith('.html')) continue
    let html = fs.readFileSync(f.full, 'utf8')
    let changed = false
    if (html.includes('href="/manifest.json"')) {
      html = html.replaceAll('href="/manifest.json"', 'href="/manifest.webmanifest"')
      changed = true
    }
    if (isStaticContentPage(f.rel)) {
      const stripped = stripNextRuntime(html)
      if (stripped !== html) {
        html = stripped
        changed = true
      }
    }
    // Drop the layout's manual high-priority icon preload in the static
    // export. Home gets an automatic preload from its real header image;
    // other pages never use icon-192, so the manual preload warns as unused.
    const noIconPreload = html.replace(
      /<link(?=[^>]*rel="preload")(?=[^>]*href="\/icon-192\.png")(?=[^>]*fetchPriority="high")[^>]*\/?>/g,
      '',
    )
    if (noIconPreload !== html) {
      html = noIconPreload
      changed = true
    }
    // On pages that do not show the header icon, also remove the preload hint
    // from the RSC payload. React hydration would otherwise add the preload
    // again and warn that the image was not used.
    if (f.rel !== 'index.html') {
      const iconHint = String.raw`:HL[\"/icon-192.png\",\"image\",{\"fetchPriority\":\"high\"}]`
      const iconPreload = String.raw`{\"rel\":\"preload\",\"as\":\"image\",\"href\":\"/icon-192.png\",\"fetchPriority\":\"high\"}`
      if (html.includes(iconHint)) {
        const flightNl = String.raw`\n`
        html = html.replaceAll(flightNl + iconHint, '')
        html = html.replaceAll(
          iconPreload,
          String.raw`{\"rel\":\"icon\",\"href\":\"/icon-192.png\"}`,
        )
        changed = true
      }
    }
    if (changed) fs.writeFileSync(f.full, html)
  }

  // PWA files must survive into the static export.
  const manifestPath = path.join(OUT, 'manifest.webmanifest')
  if (!fs.existsSync(manifestPath)) {
    throw new Error('out/manifest.webmanifest is missing from the static export')
  }
  const webManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  if (
    webManifest.name !== 'NeutralWire' ||
    webManifest.short_name !== 'NeutralWire' ||
    webManifest.start_url !== '/' ||
    webManifest.display !== 'standalone' ||
    typeof webManifest.theme_color !== 'string' ||
    !Array.isArray(webManifest.icons) ||
    !webManifest.icons.some((icon) => icon.sizes === '192x192') ||
    !webManifest.icons.some((icon) => icon.sizes === '512x512')
  ) {
    throw new Error('out/manifest.webmanifest is missing required PWA fields')
  }
  if (!fs.existsSync(path.join(OUT, 'sw.js'))) {
    throw new Error('out/sw.js is missing from the static export')
  }
  for (const icon of ['icon-192.png', 'icon-512.png']) {
    if (!fs.existsSync(path.join(OUT, icon))) {
      throw new Error(`out/${icon} is missing from the static export`)
    }
  }

  // The AI Catalog for PulseMCP must survive into the static export unchanged.
  const aiCatalogSourcePath = path.join(ROOT, 'public', '.well-known', 'ai-catalog.json')
  const aiCatalogOutPath = path.join(OUT, '.well-known', 'ai-catalog.json')
  if (!fs.existsSync(aiCatalogOutPath)) {
    throw new Error('out/.well-known/ai-catalog.json is missing from the static export')
  }
  const aiCatalogSource = fs.readFileSync(aiCatalogSourcePath)
  const aiCatalogOut = fs.readFileSync(aiCatalogOutPath)
  if (!aiCatalogSource.equals(aiCatalogOut)) {
    throw new Error(
      'out/.well-known/ai-catalog.json does not match public/.well-known/ai-catalog.json',
    )
  }
  const aiCatalog = JSON.parse(aiCatalogOut.toString('utf8'))
  if (
    aiCatalog.specVersion !== '1.0' ||
    !Array.isArray(aiCatalog.entries) ||
    aiCatalog.entries.length === 0
  ) {
    throw new Error('out/.well-known/ai-catalog.json is not a valid AI Catalog')
  }
  console.log('[pages-build] verified /.well-known/ai-catalog.json')

  const homeAssets = verifyHomeExportAssets(OUT)
  console.log(`[pages-build] verified ${homeAssets.checked} home JSON assets`)
  const categoryRooms = verifyHomeCategoryRooms(OUT)
  console.log(
    `[pages-build] verified home category rooms: ${Object.entries(categoryRooms.counts)
      .map(([cat, count]) => `${cat}=${count}`)
      .join(', ')}`,
  )
  const storyAssets = verifyStoryExportAssets(OUT)
  console.log(`[pages-build] verified ${storyAssets.checked} story snapshot files`)

  // Every story in the snapshot must have a pre-rendered page, and every
  // story page must be listed in the sitemap. Fail the build if either set
  // drifts from the snapshot.
  const snapshotStoryIds = collectSnapshotStoryIds(path.join(OUT, 'data'))
  const storyDir = path.join(OUT, 'story')
  const storyPageIds = new Set(
    fs.existsSync(storyDir)
      ? fs
          .readdirSync(storyDir, { withFileTypes: true })
          .filter(
            (entry) =>
              entry.isDirectory() && fs.existsSync(path.join(storyDir, entry.name, 'index.html')),
          )
          .map((entry) => entry.name)
      : [],
  )
  const missingStoryPages = snapshotStoryIds.filter((id) => !storyPageIds.has(id))
  if (storyPageIds.size !== snapshotStoryIds.length || missingStoryPages.length > 0) {
    throw new Error(
      `expected ${snapshotStoryIds.length} story pages, found ${storyPageIds.size}` +
        (missingStoryPages.length
          ? ` (missing ${missingStoryPages.slice(0, 5).join(', ')}${missingStoryPages.length > 5 ? ' ...' : ''})`
          : ''),
    )
  }
  console.log(`[pages-build] verified ${storyPageIds.size} story pages`)

  const sitemapPath = path.join(OUT, 'sitemap.xml')
  if (!fs.existsSync(sitemapPath)) {
    throw new Error('out/sitemap.xml is missing from the static export')
  }
  const sitemapXml = fs.readFileSync(sitemapPath, 'utf8')
  if (!sitemapXml.includes('<urlset') || !sitemapXml.includes('</urlset>')) {
    throw new Error('out/sitemap.xml is not a valid urlset document')
  }
  const sitemapLocs = [...sitemapXml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) =>
    m[1].replace(/&amp;/g, '&'),
  )
  if (sitemapLocs.length >= 50_000) {
    throw new Error(
      `sitemap.xml has ${sitemapLocs.length} URLs, at or over the 50,000 URL per-file limit`,
    )
  }
  const sitemapStoryIds = new Set(
    sitemapLocs
      .map((loc) => /^https:\/\/neutralwire\.org\/story\/([^/?#]+)$/.exec(loc)?.[1])
      .filter(Boolean)
      .map((id) => decodeURIComponent(id)),
  )
  const missingSitemapStories = snapshotStoryIds.filter((id) => !sitemapStoryIds.has(id))
  if (sitemapStoryIds.size !== snapshotStoryIds.length || missingSitemapStories.length > 0) {
    throw new Error(
      `sitemap.xml lists ${sitemapStoryIds.size} story URLs, expected ${snapshotStoryIds.length}` +
        (missingSitemapStories.length ? ` (missing ${missingSitemapStories.slice(0, 5).join(', ')})` : ''),
    )
  }
  console.log(
    `[pages-build] verified sitemap.xml has ${sitemapLocs.length} URLs including all ${sitemapStoryIds.size} story pages`,
  )
  const extensionManifest = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'extension', 'manifest.json'), 'utf8'),
  )
  const extensionAssets = verifyExtensionExportAssets(OUT, extensionManifest.version)
  console.log(`[pages-build] verified ${extensionAssets.checked} extension packages`)

  const compareDir = path.join(OUT, 'compare')
  if (!fs.existsSync(path.join(compareDir, 'index.html'))) {
    throw new Error('out/compare/index.html is missing from the static export')
  }
  const comparePages = fs
    .readdirSync(compareDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(compareDir, entry.name, 'index.html')))
  console.log(`[pages-build] verified ${comparePages.length} compare pages`)

  const compareEmbedDir = path.join(OUT, 'embed', 'compare')
  if (!fs.existsSync(compareEmbedDir)) {
    throw new Error('out/embed/compare is missing from the static export')
  }
  const compareEmbedPages = fs
    .readdirSync(compareEmbedDir, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        entry.name.endsWith('.html') &&
        /^[a-z0-9-]+-vs-[a-z0-9-]+\.html$/.test(entry.name),
    )
  if (compareEmbedPages.length !== comparePages.length) {
    throw new Error(
      `expected ${comparePages.length} compare embed pages, found ${compareEmbedPages.length}`,
    )
  }
  console.log(`[pages-build] verified ${compareEmbedPages.length} compare embed pages`)

  const reportsDir = path.join(OUT, 'reports')
  if (!fs.existsSync(path.join(reportsDir, 'index.html'))) {
    throw new Error('out/reports/index.html is missing from the static export')
  }
  const reportPages = fs
    .readdirSync(reportsDir, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        /^\d{4}-\d{2}-\d{2}$/.test(entry.name) &&
        fs.existsSync(path.join(reportsDir, entry.name, 'index.html')),
    )
  console.log(`[pages-build] verified ${reportPages.length} report day pages`)

  const weeklyFile = path.join(ROOT, 'public', 'data', 'weekly.json')
  if (!fs.existsSync(weeklyFile)) {
    throw new Error('public/data/weekly.json is missing')
  }
  const weeklyJson = JSON.parse(fs.readFileSync(weeklyFile, 'utf8'))
  const weeklyWeeks = Array.isArray(weeklyJson.weeks) ? weeklyJson.weeks : []
  if (weeklyWeeks.length === 0) {
    throw new Error('weekly.json has no weekly reports')
  }
  const weekDir = path.join(OUT, 'week')
  if (!fs.existsSync(path.join(weekDir, 'index.html'))) {
    throw new Error('out/week/index.html is missing from the static export')
  }
  const weeksIndexHtml = fs.readFileSync(path.join(weekDir, 'index.html'), 'utf8')
  for (const week of weeklyWeeks) {
    const key = typeof week?.key === 'string' ? week.key : ''
    if (!/^\d{4}-W\d{2}$/.test(key)) {
      throw new Error(`weekly.json has invalid week key ${JSON.stringify(week?.key)}`)
    }
    const weekPath = path.join(weekDir, key, 'index.html')
    if (!fs.existsSync(weekPath)) {
      throw new Error(`out/week/${key}/index.html is missing from the static export`)
    }
    const weekHtml = fs.readFileSync(weekPath, 'utf8')
    if (!weekHtml.includes(`data-week-page="${key}"`)) {
      throw new Error(`out/week/${key}/index.html is missing the week report markup`)
    }
    if (!weeksIndexHtml.includes(`/week/${key}`)) {
      throw new Error(`out/week/index.html is missing /week/${key}`)
    }
    if (!weeksIndexHtml.includes(`/feed/week/${key}.xml`)) {
      throw new Error(`out/week/index.html is missing /feed/week/${key}.xml`)
    }
    if (!sitemapLocs.includes(`https://neutralwire.org/week/${key}`)) {
      throw new Error(`sitemap.xml is missing /week/${key}`)
    }
    if (!sitemapLocs.includes(`https://neutralwire.org/feed/week/${key}.xml`)) {
      throw new Error(`sitemap.xml is missing /feed/week/${key}.xml`)
    }
  }
  if (!sitemapLocs.includes('https://neutralwire.org/week')) {
    throw new Error('sitemap.xml is missing /week')
  }
  console.log(`[pages-build] verified ${weeklyWeeks.length} weekly report pages, feeds and sitemap entries`)

  const dateArchiveFile = path.join(ROOT, 'public', 'data', 'date-archive.json')
  if (!fs.existsSync(dateArchiveFile)) {
    throw new Error('public/data/date-archive.json is missing')
  }
  const dateArchive = JSON.parse(fs.readFileSync(dateArchiveFile, 'utf8'))
  const dateDays = (Array.isArray(dateArchive.days) ? dateArchive.days : [])
    .map((day) => day?.date)
    .filter((date) => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date))
  const dateDir = path.join(OUT, 'date')
  if (!fs.existsSync(path.join(dateDir, 'index.html'))) {
    throw new Error('out/date/index.html is missing from the static export')
  }
  for (const date of dateDays) {
    if (!fs.existsSync(path.join(dateDir, date, 'index.html'))) {
      throw new Error(`out/date/${date}/index.html is missing from the static export`)
    }
    if (!sitemapLocs.includes(`https://neutralwire.org/date/${date}`)) {
      throw new Error(`sitemap.xml is missing the date archive page /date/${date}`)
    }
  }
  if (!sitemapLocs.includes('https://neutralwire.org/date')) {
    throw new Error('sitemap.xml is missing /date')
  }
  console.log(`[pages-build] verified ${dateDays.length} dated archive pages`)

  // Static RSS feeds and the /feeds/ index. Fail the build if any feed is
  // missing, invalid XML, empty, or if the feed counts drift from the outlet,
  // compare pair and dated archive counts. The sitemap carries only /feeds/.
  const feedsFile = path.join(ROOT, 'public', 'data', 'feeds.json')
  if (!fs.existsSync(feedsFile)) {
    throw new Error('public/data/feeds.json is missing')
  }
  const catalog = JSON.parse(fs.readFileSync(feedsFile, 'utf8'))
  const outletPages = fs
    .readdirSync(path.join(OUT, 'outlet'), { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        fs.existsSync(path.join(OUT, 'outlet', entry.name, 'index.html')),
    )
  const catalogOutlets = Array.isArray(catalog.outlets) ? catalog.outlets : []
  const catalogPairs = Array.isArray(catalog.pairs) ? catalog.pairs : []
  const catalogDates = Array.isArray(catalog.dates) ? catalog.dates : []
  const catalogWeeks = Array.isArray(catalog.weeks) ? catalog.weeks : []
  const catalogCountries = Array.isArray(catalog.countries) ? catalog.countries : []
  const hubsFile = path.join(ROOT, 'public', 'data', 'hubs.json')
  if (!fs.existsSync(hubsFile)) {
    throw new Error('public/data/hubs.json is missing')
  }
  const hubs = JSON.parse(fs.readFileSync(hubsFile, 'utf8'))
  const hubCountries = Array.isArray(hubs.countries) ? hubs.countries : []
  const hubTopics = Array.isArray(hubs.topics) ? hubs.topics : []
  if (hubCountries.length === 0) {
    throw new Error('hubs.json has no country hubs')
  }
  if (hubTopics.length === 0) {
    throw new Error('hubs.json has no topic hubs')
  }
  if (catalogCountries.length !== hubCountries.length) {
    throw new Error(
      `feeds.json has ${catalogCountries.length} country feeds, expected ${hubCountries.length}`,
    )
  }
  if (catalogOutlets.length !== outletPages.length) {
    throw new Error(
      `feeds.json has ${catalogOutlets.length} outlet feeds, expected ${outletPages.length}`,
    )
  }
  if (catalogPairs.length !== comparePages.length) {
    throw new Error(
      `feeds.json has ${catalogPairs.length} compare pair feeds, expected ${comparePages.length}`,
    )
  }
  if (catalogDates.length !== dateDays.length) {
    throw new Error(
      `feeds.json has ${catalogDates.length} date feeds, expected ${dateDays.length}`,
    )
  }
  if (catalogWeeks.length !== weeklyWeeks.length) {
    throw new Error(
      `feeds.json has ${catalogWeeks.length} weekly feeds, expected ${weeklyWeeks.length}`,
    )
  }

  const verifyFeedKind = (kind, entries, dir, limitItems) => {
    if (!fs.existsSync(dir)) {
      throw new Error(`out/feed/${kind} is missing from the static export`)
    }
    const files = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.xml'))
    if (files.length !== entries.length) {
      throw new Error(
        `expected ${entries.length} ${kind} feed files, found ${files.length}`,
      )
    }
    const expectedNames = new Set(entries.map((entry) => entry.feedPath.split('/').pop()))
    for (const entry of entries) {
      const name = entry.feedPath.split('/').pop()
      if (!expectedNames.has(name)) continue
      const file = path.join(dir, name)
      if (!fs.existsSync(file)) {
        throw new Error(`missing ${kind} feed file for ${entry.feedPath}`)
      }
      const xml = fs.readFileSync(file, 'utf8')
      const checked = validateRssXml(xml)
      if (!checked.ok) {
        throw new Error(`invalid ${kind} feed ${entry.feedPath}: ${checked.error}`)
      }
      if (checked.itemCount === 0) {
        throw new Error(`empty ${kind} feed ${entry.feedPath}`)
      }
      if (!Array.isArray(entry.items) || entry.items.length !== checked.itemCount) {
        throw new Error(
          `${kind} feed ${entry.feedPath} has ${checked.itemCount} XML items but feeds.json says ${
            Array.isArray(entry.items) ? entry.items.length : 0
          }`,
        )
      }
      if (entry.count !== checked.itemCount) {
        throw new Error(
          `${kind} feed ${entry.feedPath} has ${checked.itemCount} items but its catalog count is ${entry.count}`,
        )
      }
      if (limitItems && checked.itemCount > limitItems) {
        throw new Error(
          `${kind} feed ${entry.feedPath} has ${checked.itemCount} items, over the ${limitItems} limit`,
        )
      }
    }
  }
  verifyFeedKind('outlet', catalogOutlets, path.join(OUT, 'feed', 'outlet'), 30)
  verifyFeedKind('country', catalogCountries, path.join(OUT, 'feed', 'country'), 30)
  verifyFeedKind('compare', catalogPairs, path.join(OUT, 'feed', 'compare'), 30)
  verifyFeedKind('date', catalogDates, path.join(OUT, 'feed', 'date'), 0)
  verifyFeedKind('week', catalogWeeks, path.join(OUT, 'feed', 'week'), 0)

  const feedsIndexPath = path.join(OUT, 'feeds', 'index.html')
  if (!fs.existsSync(feedsIndexPath)) {
    throw new Error('out/feeds/index.html is missing from the static export')
  }
  const feedsIndexSize = fs.statSync(feedsIndexPath).size
  if (feedsIndexSize >= 400 * 1024) {
    throw new Error(`out/feeds/index.html is ${feedsIndexSize} bytes, over the 400 KB limit`)
  }
  const feedsHtml = fs.readFileSync(feedsIndexPath, 'utf8')
  for (const entry of [...catalogOutlets, ...catalogCountries, ...catalogPairs, ...catalogDates, ...catalogWeeks]) {
    if (!feedsHtml.includes(entry.feedPath)) {
      throw new Error(`out/feeds/index.html is missing ${entry.feedPath}`)
    }
  }
  if (!sitemapLocs.includes('https://neutralwire.org/feeds')) {
    throw new Error('sitemap.xml is missing /feeds')
  }
  const opmlPath = path.join(OUT, 'feeds', 'neutralwire.opml')
  if (!fs.existsSync(opmlPath)) {
    throw new Error('out/feeds/neutralwire.opml is missing from the static export')
  }
  const opmlXml = fs.readFileSync(opmlPath, 'utf8')
  const opmlSize = fs.statSync(opmlPath).size
  const opmlChecked = validateOpmlCatalog(opmlXml, catalog)
  if (!opmlChecked.ok) {
    throw new Error(`out/feeds/neutralwire.opml is invalid: ${opmlChecked.error}`)
  }
  const expectedFeedCount =
    catalogOutlets.length + catalogPairs.length + catalogDates.length + catalogWeeks.length + catalogCountries.length
  if (opmlChecked.feedCount !== expectedFeedCount) {
    throw new Error(
      `out/feeds/neutralwire.opml has ${opmlChecked.feedCount} feeds, expected ${expectedFeedCount}`,
    )
  }
  if (opmlSize >= 200 * 1024) {
    console.warn(`[pages-build] warning: out/feeds/neutralwire.opml is ${opmlSize} bytes, over 200 KB`)
  }
  if (!feedsHtml.includes('data-feed-downloads')) {
    throw new Error('out/feeds/index.html is missing the downloads block')
  }
  for (const href of ['/feeds/neutralwire.opml', '/data/feeds.json']) {
    if (!feedsHtml.includes(`href="${href}"`)) {
      throw new Error(`out/feeds/index.html downloads block is missing ${href}`)
    }
  }
  if (!fs.existsSync(path.join(OUT, 'data', 'feeds.json'))) {
    throw new Error('out/data/feeds.json is missing from the static export')
  }
  if (!sitemapLocs.includes('https://neutralwire.org/feeds/neutralwire.opml')) {
    throw new Error('sitemap.xml is missing /feeds/neutralwire.opml')
  }
  const sitemapFeedXml = sitemapLocs.filter((loc) => /\/feed\/(?:outlet|country|compare|date)\/[^/]+\.xml$/.test(loc))
  if (sitemapFeedXml.length > 0) {
    throw new Error(`sitemap.xml must not list RSS feed files (found ${sitemapFeedXml[0]})`)
  }
  console.log(
    `[pages-build] verified ${catalogOutlets.length} outlet feeds, ${catalogCountries.length} country feeds, ${catalogPairs.length} compare feeds, ${catalogDates.length} date feeds and ${catalogWeeks.length} weekly feeds (${feedsIndexSize} byte /feeds/ index)`,
  )
  console.log(
    `[pages-build] verified /feeds/neutralwire.opml has ${opmlChecked.feedCount} feeds in ${opmlSize} bytes and is listed in sitemap.xml`,
  )

  const countriesIndexPath = path.join(OUT, 'countries', 'index.html')
  if (!fs.existsSync(countriesIndexPath)) {
    throw new Error('out/countries/index.html is missing from the static export')
  }
  const countriesIndexHtml = fs.readFileSync(countriesIndexPath, 'utf8')
  const countryRows = (countriesIndexHtml.match(/data-country-row=/g) || []).length
  if (countryRows !== hubCountries.length) {
    throw new Error(
      `out/countries/index.html lists ${countryRows} country hubs, expected ${hubCountries.length}`,
    )
  }
  for (const hub of hubCountries) {
    const slug = typeof hub?.slug === 'string' ? hub.slug : ''
    if (!/^[a-z0-9-]+$/.test(slug)) {
      throw new Error(`hubs.json has invalid country slug ${JSON.stringify(hub?.slug)}`)
    }
    if (!fs.existsSync(path.join(OUT, 'country', slug, 'index.html'))) {
      throw new Error(`out/country/${slug}/index.html is missing from the static export`)
    }
    if (!countriesIndexHtml.includes(`/country/${slug}`)) {
      throw new Error(`out/countries/index.html is missing /country/${slug}`)
    }
    if (!sitemapLocs.includes(`https://neutralwire.org/country/${slug}`)) {
      throw new Error(`sitemap.xml is missing /country/${slug}`)
    }
  }
  if (!sitemapLocs.includes('https://neutralwire.org/countries')) {
    throw new Error('sitemap.xml is missing /countries')
  }

  const topicsIndexPath = path.join(OUT, 'topics', 'index.html')
  if (!fs.existsSync(topicsIndexPath)) {
    throw new Error('out/topics/index.html is missing from the static export')
  }
  const topicsIndexHtml = fs.readFileSync(topicsIndexPath, 'utf8')
  const topicRows = (topicsIndexHtml.match(/data-topic-row=/g) || []).length
  if (topicRows !== hubTopics.length) {
    throw new Error(
      `out/topics/index.html lists ${topicRows} topic hubs, expected ${hubTopics.length}`,
    )
  }
  for (const hub of hubTopics) {
    const slug = typeof hub?.slug === 'string' ? hub.slug : ''
    if (!/^[a-z0-9-]+$/.test(slug)) {
      throw new Error(`hubs.json has invalid topic slug ${JSON.stringify(hub?.slug)}`)
    }
    if (!fs.existsSync(path.join(OUT, 'topic', slug, 'index.html'))) {
      throw new Error(`out/topic/${slug}/index.html is missing from the static export`)
    }
    if (!topicsIndexHtml.includes(`/topic/${slug}`)) {
      throw new Error(`out/topics/index.html is missing /topic/${slug}`)
    }
    if (!sitemapLocs.includes(`https://neutralwire.org/topic/${slug}`)) {
      throw new Error(`sitemap.xml is missing /topic/${slug}`)
    }
  }
  if (!sitemapLocs.includes('https://neutralwire.org/topics')) {
    throw new Error('sitemap.xml is missing /topics')
  }
  console.log(
    `[pages-build] verified ${hubCountries.length} country hubs and ${hubTopics.length} topic hubs`,
  )

  const methodPath = path.join(OUT, 'method', 'index.html')
  if (!fs.existsSync(methodPath)) {
    throw new Error('out/method/index.html is missing from the static export')
  }
  const methodHtml = fs.readFileSync(methodPath, 'utf8')
  if (!methodHtml.includes('data-method-example')) {
    throw new Error('out/method/index.html is missing the worked example')
  }
  if (!sitemapLocs.includes('https://neutralwire.org/method')) {
    throw new Error('sitemap.xml is missing /method')
  }
  console.log('[pages-build] verified /method page and sitemap entry')

  // Citation page and the two LLM guide files (llms.txt, llms-full.txt).
  const citePath = path.join(OUT, 'cite', 'index.html')
  if (!fs.existsSync(citePath)) {
    throw new Error('out/cite/index.html is missing from the static export')
  }
  const citeHtml = fs.readFileSync(citePath, 'utf8')
  if (!citeHtml.includes('data-cite=') || !citeHtml.includes('CC BY 4.0')) {
    throw new Error('out/cite/index.html is missing the citation examples or licence')
  }
  for (const rel of ['llms.txt', 'llms-full.txt']) {
    const file = path.join(OUT, rel)
    if (!fs.existsSync(file)) {
      throw new Error(`out/${rel} is missing from the static export`)
    }
    const text = fs.readFileSync(file, 'utf8')
    if (!text.includes('https://neutralwire.org/api/v1/feed')) {
      throw new Error(`out/${rel} is missing the data endpoints`)
    }
    if (!sitemapLocs.includes(`https://neutralwire.org/${rel}`)) {
      throw new Error(`sitemap.xml is missing /${rel}`)
    }
  }
  if (!sitemapLocs.includes('https://neutralwire.org/cite')) {
    throw new Error('sitemap.xml is missing /cite')
  }
  console.log('[pages-build] verified /cite page, llms.txt, llms-full.txt and sitemap entries')

  // Every split markup element must carry whole-number shares that add to 100
  // (or 0/0/0 when there are no mentions). Fail the build on any bad split so
  // a deployment can never publish broken maths.
  const splitFailures = []
  let splitTags = 0
  let splitPages = 0
  for (const f of walkFiles(OUT)) {
    if (!f.rel.endsWith('.html')) continue
    const rawHtml = fs.readFileSync(f.full, 'utf8')
    const visible = rawHtml.replace(/<script\b[\s\S]*?<\/script>/gi, '')
    if (!visible.includes('data-split-check') && !visible.includes('data-split="')) continue
    const tags =
      visible.match(/<[^>]*\b(?:data-split-check|data-split)="[^"]*"[^>]*>/g) || []
    if (tags.length === 0) continue
    splitPages += 1
    for (const tag of tags) {
      const attr = (name) => {
        const match = tag.match(new RegExp(`${name}="([^"]*)"`))
        return match ? match[1] : null
      }
      const compact = attr('data-split')
      let total
      let left
      let center
      let right
      if (compact !== null) {
        const parts = compact.split(',')
        total = Number(parts[0])
        left = Number(parts[1])
        center = Number(parts[2])
        right = Number(parts[3])
      } else {
        total = Number(attr('data-split-total'))
        left = Number(attr('data-split-left-percent'))
        center = Number(attr('data-split-center-percent'))
        right = Number(attr('data-split-right-percent'))
      }
      splitTags += 1
      const ok =
        Number.isInteger(total) &&
        Number.isInteger(left) &&
        Number.isInteger(center) &&
        Number.isInteger(right) &&
        total >= 0 &&
        left >= 0 &&
        center >= 0 &&
        right >= 0 &&
        left <= 100 &&
        center <= 100 &&
        right <= 100 &&
        (total === 0 ? left === 0 && center === 0 && right === 0 : left + center + right === 100)
      if (!ok) {
        splitFailures.push(`${f.rel}: total=${total} left=${left} center=${center} right=${right}`)
      }
    }
  }
  if (splitFailures.length > 0) {
    throw new Error(
      `split shares do not add to 100 on ${splitFailures.length} element(s): ${splitFailures.slice(0, 5).join('; ')}`,
    )
  }
  if (splitTags === 0) {
    throw new Error('no split markup was found in the static export')
  }
  console.log(
    `[pages-build] verified ${splitTags} split elements on ${splitPages} pages all add to 100`,
  )

  // Accessibility checks on the five busiest page types: exactly one h1,
  // alt + width/height on every image, and labelled read-more links.
  const allHtml = walkFiles(OUT).filter((f) => f.rel.endsWith('.html')).map((f) => f.rel)
  const pick = (candidates, prefixes) =>
    candidates.find((rel) => prefixes.some((prefix) => rel.startsWith(prefix)))
  const pageSamples = [
    ['home', allHtml.find((rel) => rel === 'index.html')],
    ['story', pick(allHtml, ['story/'])],
    ['outlet', pick(allHtml, ['outlet/'])],
    ['compare', pick(allHtml, ['compare/'])],
    ['week', pick(allHtml, ['week/'])],
  ]
  for (const [label, rel] of pageSamples) {
    if (!rel) throw new Error(`a11y audit: no ${label} page found in out/`)
    const audit = auditPageHtml(fs.readFileSync(path.join(OUT, rel), 'utf8'))
    if (!audit.ok) {
      throw new Error(`a11y audit failed for ${label} (${rel}): ${audit.issues.join('; ')}`)
    }
  }
  console.log(
    `[pages-build] a11y audit passed for ${pageSamples.map(([label, rel]) => `${label}=${rel}`).join(', ')}`,
  )

  // Internal link check: every HTML href/src, sitemap URL, OPML URL, feed
  // catalogue URL and feed link must resolve to a real file in out/.
  const linkCheck = checkSiteLinks({
    outDir: OUT,
    feedCatalogPath: path.join(OUT, 'data', 'feeds.json'),
  })
  if (!linkCheck.ok) {
    throw new Error(
      `dead internal links found: ${linkCheck.deadLinks.length} (see [link-check] lines above)`,
    )
  }

  const finalFiles = walkFiles(OUT)
  const totalBytes = finalFiles.reduce((sum, f) => sum + f.size, 0)
  const mib = (totalBytes / (1024 * 1024)).toFixed(1)
  console.log(
    `[pages-build] ${finalFiles.length} files, ${mib} MiB in out/ (${((Date.now() - BUILD_STARTED_AT) / 1000).toFixed(1)}s)`,
  )
  if (totalBytes > MAX_PAGES_BYTES) {
    throw new Error(
      `Pages artifact is ${mib} MiB, over GitHub Pages' 1 GiB published-site limit`,
    )
  }
}

function main() {
  if (!fs.existsSync(path.join(ROOT, 'public', 'data', 'manifest.json'))) {
    throw new Error('public/data is missing — run scripts/export-static-data.mjs first')
  }
  const packages = spawnSync(process.execPath, ['scripts/build-extension-packages.mjs'], {
    cwd: ROOT,
    stdio: 'inherit',
  })
  if (packages.status !== 0) {
    throw new Error(`extension package build failed with exit ${packages.status}`)
  }
  fs.rmSync(STASH, { recursive: true, force: true })
  fs.mkdirSync(STASH, { recursive: true })
  let restored = false
  const restore = () => {
    if (restored) return
    restored = true
    for (const name of ['api', 'share']) {
      const live = path.join(SRC_APP, name)
      const saved = path.join(STASH, name)
      fs.rmSync(live, { recursive: true, force: true })
      if (fs.existsSync(saved)) fs.renameSync(saved, live)
    }
    fs.rmSync(STASH, { recursive: true, force: true })
  }
  const onSignal = (sig) => {
    restore()
    process.exit(sig === 'SIGINT' ? 130 : 143)
  }
  process.on('SIGINT', onSignal)
  process.on('SIGTERM', onSignal)

  try {
    for (const name of ['api', 'share']) {
      const live = path.join(SRC_APP, name)
      if (fs.existsSync(live)) fs.renameSync(live, path.join(STASH, name))
    }
    for (const name of ['api', 'share']) {
      const replacement = path.join(PAGES_SRC, name)
      if (fs.existsSync(replacement)) copyDir(replacement, path.join(SRC_APP, name))
    }

    fs.rmSync(OUT, { recursive: true, force: true })
    const llms = writeLlmsFiles(ROOT)
    console.log(
      `[pages-build] refreshed llms.txt and llms-full.txt for ${llms.stories} stories and ${llms.outlets} outlets`,
    )
    const build = spawnSync('npx', ['--yes', 'next', 'build'], {
      cwd: ROOT,
      stdio: 'inherit',
      env: {
        ...process.env,
        NEXT_STATIC_EXPORT: '1',
        NEXT_PUBLIC_STATIC_HOST: '1',
      },
    })
    if (build.status !== 0) {
      throw new Error(`next build failed with exit ${build.status}`)
    }
    postprocess()
  } finally {
    restore()
  }

  // Deterministic summary for logs/CI.
  const hash = crypto.createHash('sha256')
  for (const f of walkFiles(OUT).sort((a, b) => a.rel.localeCompare(b.rel))) {
    hash.update(f.rel)
    hash.update(String(f.size))
  }
  console.log(`[pages-build] artifact digest ${hash.digest('hex').slice(0, 16)}`)
}

main()
