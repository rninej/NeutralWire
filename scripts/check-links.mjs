#!/usr/bin/env node
/**
 * Internal link checker for the static Pages export.
 *
 * It reads every .html file in out/, plus sitemap.xml, the OPML catalogue,
 * the built feed catalogue (/data/feeds.json) and generated RSS feeds.
 * Internal links must resolve to a real file in out/. External links are
 * ignored unless their hostname belongs to NeutralWire.
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const OWN_HOSTS = new Set([
  'neutralwire.org',
  'www.neutralwire.org',
  'neutralwire.app',
  'www.neutralwire.app',
])

// Dead links found on the first run before the fixes in this change.
// The build keeps printing this baseline next to the current count.
export const DEAD_LINKS_BEFORE_FIXES = 68

const SKIP_SCHEME = /^(?:mailto|tel|javascript|data|blob|about|sms|geo|irc|whatsapp|fb|twitter|intent):/i

function walkFiles(dir, rel = '', out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const childRel = rel ? `${rel}/${entry.name}` : entry.name
    const child = path.join(dir, entry.name)
    if (entry.isDirectory()) walkFiles(child, childRel, out)
    else if (entry.isFile()) out.push({ rel: childRel, full: child })
  }
  return out
}

function decodeEntities(value) {
  return String(value)
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try { return String.fromCodePoint(parseInt(hex, 16)) } catch { return _ }
    })
    .replace(/&#(\d+);/g, (_, num) => {
      try { return String.fromCodePoint(Number(num)) } catch { return _ }
    })
}

function readAttr(attrs, name) {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
  const m = re.exec(attrs)
  if (!m) return null
  return decodeEntities(m[1] ?? m[2] ?? m[3] ?? '')
}

function htmlLinkValues(html) {
  // Keep opening <script src=...> tags, but drop inline script/style bodies so
  // RSC payload strings inside scripts are not mistaken for real hrefs.
  const markup = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1</script>')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
  const values = []
  const tagRe = /<[a-zA-Z][^>]*>/g
  let tag
  while ((tag = tagRe.exec(markup))) {
    const attrs = tag[0].slice(1, -1)
    const attrRe = /\b(href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi
    let m
    while ((m = attrRe.exec(attrs))) {
      values.push(decodeEntities(m[2] ?? m[3] ?? m[4] ?? ''))
    }
  }
  return values
}

function isHtmlPagePath(pathname) {
  return pathname === '/' || pathname.endsWith('/') || !/\.[a-zA-Z0-9]{1,8}$/.test(pathname)
}

export function pageUrlForFile(rel) {
  const clean = rel.replace(/\\/g, '/')
  if (clean === 'index.html') return 'https://neutralwire.org/'
  if (clean.endsWith('/index.html')) return `https://neutralwire.org/${clean.slice(0, -'index.html'.length)}`
  return `https://neutralwire.org/${clean}`
}

/**
 * Classify one raw href/src. Returns null for external links and non-HTTP
 * schemes. Own-domain links are resolved to their pathname.
 */
export function classifyUrl(raw, baseUrl = 'https://neutralwire.org/') {
  const value = decodeEntities(String(raw ?? '')).trim()
  if (!value) return null
  if (SKIP_SCHEME.test(value)) return null
  let parsed
  try {
    parsed = new URL(value, baseUrl)
  } catch {
    return { raw: value, invalid: true }
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  if (!OWN_HOSTS.has(parsed.hostname.toLowerCase())) return null
  return { raw: value, url: parsed, pathname: parsed.pathname, hash: parsed.hash, search: parsed.search }
}

export function resolveBuiltPath(pathname, files) {
  let p = pathname || '/'
  try {
    p = decodeURIComponent(p)
  } catch {
    // Keep the raw path when it is not valid percent-encoding.
  }
  p = p.replace(/\\/g, '/')
  if (!p.startsWith('/')) p = `/${p}`
  if (p === '/') return files.has('index.html') ? 'index.html' : null
  if (p.endsWith('/')) {
    const base = p.replace(/^\/+|\/+$/g, '')
    const target = base ? `${base}/index.html` : 'index.html'
    return files.has(target) ? target : null
  }
  const withoutLead = p.replace(/^\/+/, '')
  const candidates = [withoutLead, `${withoutLead}/index.html`]
  if (!/\.[a-zA-Z0-9]{1,8}$/.test(withoutLead)) candidates.push(`${withoutLead}.html`)
  for (const candidate of candidates) {
    if (files.has(candidate)) return candidate
  }
  return null
}

function isFeedFile(rel) {
  return typeof rel === 'string' && rel.startsWith('feed/') && rel.endsWith('.xml')
}

function parseXmlLinkValues(xml) {
  const values = []
  const linkTagRe = /<link\b[^>]*>([\s\S]*?)<\/link>/gi
  let m
  while ((m = linkTagRe.exec(xml))) values.push(decodeEntities(m[1].trim()))
  const hrefRe = /<[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/gi
  while ((m = hrefRe.exec(xml))) values.push(decodeEntities(m[1] ?? m[2] ?? ''))
  return values.filter(Boolean)
}

/**
 * Check the built site. Returns counts and the dead-link list.
 * Options: outDir, feedCatalogPath, log, beforeDeadLinks.
 */
export function checkSiteLinks({
  outDir = path.join(process.cwd(), 'out'),
  feedCatalogPath = path.join(outDir, 'data', 'feeds.json'),
  log = console.log,
  beforeDeadLinks = DEAD_LINKS_BEFORE_FIXES,
} = {}) {
  const root = path.resolve(outDir)
  const allFiles = walkFiles(root)
  const files = new Set(allFiles.map((f) => f.rel))
  const deadLinks = []
  const pages = allFiles.filter((f) => f.rel.endsWith('.html'))
  const feedFiles = allFiles.filter((f) => isFeedFile(f.rel))

  let linksChecked = 0
  const checkedFeedFiles = new Set()

  const isBuiltPage = (resolved) =>
    typeof resolved === 'string' &&
    (resolved === 'index.html' || resolved.endsWith('/index.html') || isHtmlPagePath(`/${resolved}`))

  const checkUrl = (raw, source, baseUrl, { feedOnly = false, pageOnly = false } = {}) => {
    const classified = classifyUrl(raw, baseUrl)
    if (!classified) return
    linksChecked += 1
    if (classified.invalid) {
      deadLinks.push({ page: source, target: String(raw) })
      return
    }
    const resolved = resolveBuiltPath(classified.pathname, files)
    if (!resolved) {
      deadLinks.push({ page: source, target: String(raw), path: classified.pathname })
      return
    }
    if (feedOnly && !isFeedFile(resolved)) {
      deadLinks.push({ page: source, target: String(raw), path: classified.pathname, reason: 'not a feed file' })
      return
    }
    if (pageOnly && !isBuiltPage(resolved)) {
      deadLinks.push({ page: source, target: String(raw), path: classified.pathname, reason: 'not a built page' })
      return
    }
    if (isFeedFile(resolved)) checkedFeedFiles.add(resolved)
  }

  // 1) Every built HTML page: href and src in the HTML body.
  for (const page of pages) {
    const html = fs.readFileSync(page.full, 'utf8')
    const baseUrl = pageUrlForFile(page.rel)
    for (const raw of htmlLinkValues(html)) {
      // Hash-only and query-only links point at the current page, which exists.
      if (raw.trim() === '' || raw.trim().startsWith('#') || raw.trim().startsWith('?')) {
        linksChecked += 1
        continue
      }
      checkUrl(raw, page.rel, baseUrl)
    }
  }

  // 2) Every URL in sitemap.xml must map to a real built page (or the OPML file
  //    that the sitemap intentionally lists).
  const sitemapFile = allFiles.find((f) => f.rel === 'sitemap.xml')
  if (sitemapFile) {
    const xml = fs.readFileSync(sitemapFile.full, 'utf8')
    const locs = [...xml.matchAll(/<loc>\s*([\s\S]*?)\s*<\/loc>/gi)].map((m) =>
      decodeEntities(m[1].trim()),
    )
    for (const loc of locs) {
      checkUrl(loc, 'sitemap.xml', 'https://neutralwire.org/')
    }
  } else {
    deadLinks.push({ page: 'sitemap.xml', target: 'sitemap.xml', reason: 'missing sitemap' })
  }

  // 3) OPML outlines: xmlUrl must be a real feed file; htmlUrl must be a real page.
  const opmlFile = allFiles.find((f) => f.rel === 'feeds/neutralwire.opml')
  if (opmlFile) {
    const xml = fs.readFileSync(opmlFile.full, 'utf8')
    const outlineRe = /<outline\b[^>]*>/gi
    let outline
    while ((outline = outlineRe.exec(xml))) {
      const attrs = outline[0]
      const xmlUrl = readAttr(attrs, 'xmlUrl')
      const htmlUrl = readAttr(attrs, 'htmlUrl')
      if (xmlUrl) checkUrl(xmlUrl, 'feeds/neutralwire.opml', 'https://neutralwire.org/', { feedOnly: true })
      if (htmlUrl) checkUrl(htmlUrl, 'feeds/neutralwire.opml', 'https://neutralwire.org/', { pageOnly: true })
    }
  } else {
    deadLinks.push({ page: 'feeds/neutralwire.opml', target: 'feeds/neutralwire.opml', reason: 'missing OPML' })
  }

  // 4) Feed catalogue: every feedPath must be a real feed file and every
  //    pagePath / htmlUrl must be a real built page.
  const catalogFull = path.resolve(feedCatalogPath)
  if (fs.existsSync(catalogFull)) {
    let catalog = null
    try {
      catalog = JSON.parse(fs.readFileSync(catalogFull, 'utf8'))
    } catch {
      deadLinks.push({ page: 'data/feeds.json', target: 'data/feeds.json', reason: 'invalid JSON' })
    }
    if (catalog) {
      for (const section of ['outlets', 'pairs', 'dates', 'weeks', 'countries']) {
        const entries = Array.isArray(catalog[section]) ? catalog[section] : []
        for (const entry of entries) {
          if (!entry || typeof entry !== 'object') continue
          const source = `feeds.json:${section}:${entry.slug || entry.key || entry.date || '?'}`
          if (entry.feedPath) checkUrl(entry.feedPath, source, 'https://neutralwire.org/', { feedOnly: true })
          if (entry.pagePath) checkUrl(entry.pagePath, source, 'https://neutralwire.org/', { pageOnly: true })
          if (entry.htmlUrl) checkUrl(entry.htmlUrl, source, 'https://neutralwire.org/', { pageOnly: true })
        }
      }
    }
  } else {
    deadLinks.push({ page: 'data/feeds.json', target: 'data/feeds.json', reason: 'missing feed catalogue' })
  }

  // 5) Generated RSS feeds: channel/item <link> and atom:link href must resolve.
  for (const feed of feedFiles) {
    checkedFeedFiles.add(feed.rel)
    const xml = fs.readFileSync(feed.full, 'utf8')
    for (const raw of parseXmlLinkValues(xml)) {
      checkUrl(raw, feed.rel, pageUrlForFile(feed.rel))
    }
  }

  // Any feed URLs in the catalogue or OPML must still point at a feed file.
  const feedsChecked = checkedFeedFiles.size

  for (const dead of deadLinks) {
    const suffix = dead.path ? ` -> resolved ${dead.path}` : dead.reason ? ` (${dead.reason})` : ''
    log(`[link-check] DEAD ${dead.page} -> ${dead.target}${suffix}`)
  }
  log(
    `[link-check] summary: pages checked=${pages.length}, links checked=${linksChecked}, ` +
      `dead links before=${beforeDeadLinks}, after=${deadLinks.length}, feeds checked=${feedsChecked}`,
  )
  return {
    ok: deadLinks.length === 0,
    pagesChecked: pages.length,
    linksChecked,
    deadLinks,
    deadLinksBefore: beforeDeadLinks,
    deadLinksAfter: deadLinks.length,
    feedsChecked,
  }
}

function main() {
  const args = process.argv.slice(2)
  let outDir = path.join(process.cwd(), 'out')
  let beforeDeadLinks = DEAD_LINKS_BEFORE_FIXES
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--out' && args[i + 1]) outDir = path.resolve(args[++i])
    else if (args[i] === '--before-dead' && args[i + 1]) beforeDeadLinks = Number(args[++i])
    else if (!args[i].startsWith('--')) outDir = path.resolve(args[i])
  }
  const result = checkSiteLinks({ outDir, beforeDeadLinks })
  if (!result.ok) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main()
}
