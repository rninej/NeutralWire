/**
 * feeds-core.mjs — pure builders and validators for the static RSS 2.0 feeds.
 *
 * Used by scripts/build-open-data.mjs at build time so the static feed routes
 * only read one small JSON file (public/data/feeds.json), and by unit tests.
 * Keep the pair rules in sync with src/lib/compare-pages.ts.
 */

export const FEED_SITE_URL = 'https://neutralwire.org'
export const FEED_ITEM_LIMIT = 30
export const COMPARE_PAIR_THRESHOLD = 10
export const COMPARE_PAIR_CAP = 200

const VALID_RATINGS = new Set(['left', 'center', 'right'])

function str(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeKey(value) {
  return str(value).toLowerCase().replace(/\s+/g, ' ').trim()
}

function timestamp(value) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : null
}

function slugifyOutletName(name) {
  const base = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return base || 'outlet'
}

function buildOutletSlugs(outlets) {
  const groups = new Map()
  for (const outlet of outlets) {
    const base = slugifyOutletName(outlet.name)
    const list = groups.get(base)
    if (list) list.push(outlet)
    else groups.set(base, [outlet])
  }
  const slugs = new Map()
  for (const [base, list] of groups) {
    const sorted = [...list].sort((a, b) => {
      if (a.id === base && b.id !== base) return -1
      if (b.id === base && a.id !== base) return 1
      return a.id.localeCompare(b.id)
    })
    sorted.forEach((outlet, index) => {
      slugs.set(outlet.id, index === 0 ? base : `${base}-${index + 1}`)
    })
  }
  return slugs
}

function normalizeOutlets(openData) {
  const list = Array.isArray(openData?.outlets) ? openData.outlets : []
  const seen = new Set()
  const out = []
  for (const source of list) {
    if (!source || typeof source !== 'object') continue
    const id = str(source.id)
    const name = str(source.name)
    if (!id || !name) continue
    const key = id.toLowerCase()
    if (seen.has(key)) continue
    const rating = str(source.rating ?? source.leaning).toLowerCase()
    if (!VALID_RATINGS.has(rating)) continue
    seen.add(key)
    out.push({ id, name })
  }
  return out
}

function storyDescription(story) {
  const count = Number(story?.outletCount)
  const outlets = Array.isArray(story?.outlets) ? story.outlets.length : 0
  const total = Number.isFinite(count) && count > 0 ? count : outlets
  if (total > 1) {
    return `How ${total} outlets across left, centre and right cover this story on NeutralWire.`
  }
  if (total === 1) {
    return 'Coverage of this story on NeutralWire, compared across the political spectrum.'
  }
  return 'How outlets across left, centre and right cover this story on NeutralWire.'
}

/**
 * Build the compact catalog that powers /feeds/ and every static feed route.
 */
export function buildFeedCatalog(openData, opts = {}) {
  const site = FEED_SITE_URL
  const updatedAt = str(opts.updatedAt) || new Date().toISOString()
  const fallbackDate = Date.parse(updatedAt) || Date.now()
  const outletStories = opts.outletStories || {}
  const dateArchive = opts.dateArchive || {}
  const weeklyReports = opts.weeklyReports || {}
  const compareIds = Array.isArray(opts.compareIds) ? opts.compareIds : []

  const storyById = new Map()
  for (const story of Array.isArray(openData?.stories) ? openData.stories : []) {
    if (!story || typeof story !== 'object') continue
    const id = str(story.id)
    if (id) storyById.set(id, story)
  }

  const normalized = normalizeOutlets(openData)
  const slugs = buildOutletSlugs(normalized)
  const outletById = new Map()
  const outletByName = new Map()
  for (const outlet of normalized) {
    const slug = slugs.get(outlet.id)
    if (!slug) continue
    const entry = { id: outlet.id, name: outlet.name, slug }
    outletById.set(outlet.id.toLowerCase(), entry)
    const nameKey = normalizeKey(outlet.name)
    if (nameKey && !outletByName.has(nameKey)) outletByName.set(nameKey, entry)
  }

  const outlets = []
  for (const outlet of normalized) {
    const slug = slugs.get(outlet.id)
    if (!slug) continue
    const bucket = outletStories?.outlets?.[outlet.id.toLowerCase()]
    const rows = Array.isArray(bucket?.stories) ? bucket.stories : []
    const items = rows
      .filter((row) => row && str(row.id) && str(row.title))
      .map((row) => {
        const story = storyById.get(str(row.id))
        return {
          id: str(row.id),
          title: str(row.title),
          latestSeen: timestamp(row.latestSeen) ?? timestamp(story?.latestSeen) ?? fallbackDate,
          description: storyDescription(story),
        }
      })
      .slice(0, FEED_ITEM_LIMIT)
    const pagePath = `/outlet/${slug}`
    const feedPath = `/feed/outlet/${slug}.xml`
    if (items.length === 0) {
      // Some tracked outlets have no stories in this snapshot. Keep their feed
      // valid and non-empty with a link back to the outlet page, and let the
      // build's empty-feed validation still catch a genuinely broken output.
      items.push({
        id: `outlet-${slug}`,
        title: `${outlet.name} coverage on NeutralWire`,
        latestSeen: fallbackDate,
        description: `No stories from ${outlet.name} are in this snapshot yet. See the outlet page for the latest coverage.`,
        link: `${site}${pagePath}`,
      })
    }
    outlets.push({
      slug,
      id: outlet.id,
      name: outlet.name,
      pagePath,
      feedPath,
      title: `NeutralWire — ${outlet.name} coverage`,
      description: `Stories from ${outlet.name}, compared with left, centre and right coverage on NeutralWire.`,
      count: items.length,
      items,
    })
  }

  // Compare pairs use the same newest-1,000 snapshot and pair selection as
  // the comparison pages; each pair feed carries up to 30 shared stories.
  const outletCoverage = (story) => {
    const matched = new Map()
    for (const raw of Array.isArray(story?.outlets) ? story.outlets : []) {
      if (!raw || typeof raw !== 'object') continue
      const id = str(raw.id).toLowerCase()
      const name = normalizeKey(raw.name)
      const outlet =
        (id ? outletById.get(id) : undefined) || (name ? outletByName.get(name) : undefined)
      if (outlet && !matched.has(outlet.id)) matched.set(outlet.id, outlet)
    }
    return [...matched.values()]
  }
  const pairMap = new Map()
  for (const storyId of compareIds) {
    const story = storyById.get(str(storyId))
    if (!story) continue
    const covered = outletCoverage(story)
    if (covered.length < 2) continue
    for (let i = 0; i < covered.length; i++) {
      for (let j = i + 1; j < covered.length; j++) {
        const first = covered[i]
        const second = covered[j]
        const a = first.slug <= second.slug ? first : second
        const b = first.slug <= second.slug ? second : first
        const key = `${a.slug}-vs-${b.slug}`
        let pair = pairMap.get(key)
        if (!pair) {
          pair = { key, a, b, sharedCount: 0, stories: [] }
          pairMap.set(key, pair)
        }
        pair.sharedCount += 1
        pair.stories.push({
          id: str(story.id),
          title: str(story.title),
          latestSeen: timestamp(story.latestSeen),
          story,
        })
      }
    }
  }
  const chosenPairs = [...pairMap.values()]
    .filter((pair) => pair.sharedCount >= COMPARE_PAIR_THRESHOLD)
    .sort((x, y) => {
      if (x.sharedCount !== y.sharedCount) return y.sharedCount - x.sharedCount
      if (x.a.name !== y.a.name) return x.a.name.localeCompare(y.a.name)
      if (x.b.name !== y.b.name) return x.b.name.localeCompare(y.b.name)
      return x.key.localeCompare(y.key)
    })
    .slice(0, COMPARE_PAIR_CAP)

  const pairs = chosenPairs.map((pair) => {
    const sorted = [...pair.stories].sort((x, y) => {
      const xt = x.latestSeen ?? -Infinity
      const yt = y.latestSeen ?? -Infinity
      if (xt !== yt) return yt - xt
      return x.id.localeCompare(y.id)
    })
    const items = sorted.slice(0, FEED_ITEM_LIMIT).map((row) => ({
      id: row.id,
      title: row.title,
      latestSeen: row.latestSeen ?? fallbackDate,
      description: `${pair.a.name} and ${pair.b.name} both covered this story, compared side by side on NeutralWire.`,
    }))
    const pagePath = `/compare/${pair.key}`
    return {
      key: pair.key,
      a: { id: pair.a.id, name: pair.a.name, slug: pair.a.slug },
      b: { id: pair.b.id, name: pair.b.name, slug: pair.b.slug },
      sharedCount: pair.sharedCount,
      pagePath,
      feedPath: `/feed/compare/${pair.key}.xml`,
      title: `NeutralWire — ${pair.a.name} vs ${pair.b.name} shared coverage`,
      description: `Stories that ${pair.a.name} and ${pair.b.name} both covered, newest first, on NeutralWire.`,
      count: items.length,
      items,
    }
  })

  const days = Array.isArray(dateArchive?.days) ? dateArchive.days : []
  const dates = days
    .filter((day) => day && /^\d{4}-\d{2}-\d{2}$/.test(str(day.date)))
    .map((day) => {
      const date = str(day.date)
      const humanDate = str(day.humanDate) || date
      const items = (Array.isArray(day.stories) ? day.stories : [])
        .filter((story) => story && str(story.id) && str(story.title))
        .map((story) => ({
          id: str(story.id),
          title: str(story.title),
          latestSeen: timestamp(story.latestSeen) ?? fallbackDate,
          description: storyDescription(story),
        }))
      return {
        date,
        humanDate,
        pagePath: `/date/${date}`,
        feedPath: `/feed/date/${date}.xml`,
        title: `NeutralWire — Stories on ${humanDate}`,
        description: `Stories dated ${humanDate}, with outlet, lean and links, on NeutralWire.`,
        count: items.length,
        items,
      }
    })

  const weekRows = Array.isArray(weeklyReports?.weeks) ? weeklyReports.weeks : []
  const weeks = weekRows
    .filter((week) => week && /^\d{4}-W\d{2}$/.test(str(week.key)))
    .map((week) => {
      const key = str(week.key)
      const humanRange = str(week.humanRange) || key
      const items = (Array.isArray(week.stories) ? week.stories : [])
        .filter((story) => story && str(story.id) && str(story.title))
        .map((story) => ({
          id: str(story.id),
          title: str(story.title),
          latestSeen: timestamp(story.latestSeen) ?? fallbackDate,
          description: storyDescription(story),
        }))
      return {
        key,
        humanRange,
        pagePath: `/week/${key}`,
        feedPath: `/feed/week/${key}.xml`,
        title: `NeutralWire — Week ${key} coverage (${humanRange})`,
        description: `Seven-day weekly report for ${humanRange}: ${Number(week.storyCount) || 0} stories from ${Number(week.outletCount) || 0} outlets on NeutralWire.`,
        count: items.length,
        items,
      }
    })
    .filter((week) => week.items.length > 0)

  return { updatedAt, outlets, pairs, dates, weeks }
}

export function xmlEscape(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** Render one catalog feed entry as a complete RSS 2.0 document. */
export function renderFeedXml(feed) {
  const site = FEED_SITE_URL
  const items = Array.isArray(feed?.items) ? feed.items : []
  const pagePath = str(feed?.pagePath)
  const feedPath = str(feed?.feedPath)
  const channelLink = `${site}${pagePath}`
  const selfLink = `${site}${feedPath}`
  const itemDates = items
    .map((item) => timestamp(item.latestSeen))
    .filter((value) => value !== null)
  const lastBuildDate = itemDates.length > 0 ? Math.max(...itemDates) : Date.now()

  let itemXml = ''
  for (const item of items) {
    const id = str(item.id)
    const link = str(item.link) || `${site}/story/${encodeURIComponent(id)}`
    const pubDate = timestamp(item.latestSeen) ?? lastBuildDate
    itemXml += [
      '    <item>',
      `      <title>${xmlEscape(item.title)}</title>`,
      `      <link>${xmlEscape(link)}</link>`,
      `      <guid isPermaLink="false">${xmlEscape(item.link ? link : id)}</guid>`,
      `      <pubDate>${new Date(pubDate).toUTCString()}</pubDate>`,
      `      <description>${xmlEscape(item.description)}</description>`,
      '    </item>',
    ].join('\n')
    itemXml += '\n'
  }

  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n' +
    '  <channel>\n' +
    `    <title>${xmlEscape(feed?.title || 'NeutralWire')}</title>\n` +
    `    <link>${xmlEscape(channelLink)}</link>\n` +
    `    <description>${xmlEscape(feed?.description || 'Coverage from left, centre and right outlets on NeutralWire.')}</description>\n` +
    '    <language>en</language>\n' +
    `    <lastBuildDate>${new Date(lastBuildDate).toUTCString()}</lastBuildDate>\n` +
    '    <docs>https://www.rssboard.org/rss-specification</docs>\n' +
    `    <atom:link href="${xmlEscape(selfLink)}" rel="self" type="application/rss+xml"/>\n` +
    itemXml +
    '  </channel>\n' +
    '</rss>\n'
  )
}

const ENTITY_RE = /^&(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/

/**
 * Strict-enough XML check for generated RSS files. Catches broken nesting,
 * unescaped text ampersands, malformed tags, a missing channel and empty
 * feeds. Returns { ok, error, itemCount }.
 */
export function validateRssXml(xml) {
  if (typeof xml !== 'string' || xml.trim() === '') {
    return { ok: false, error: 'empty XML document', itemCount: 0 }
  }
  if (!/^<\?xml\s+version=["']1\.0["'][^>]*\?>\s*/.test(xml)) {
    return { ok: false, error: 'missing XML declaration', itemCount: 0 }
  }
  let i = 0
  if (xml.startsWith('\uFEFF')) i = 1
  if (xml.startsWith('<?xml', i)) {
    const end = xml.indexOf('?>', i)
    if (end < 0) return { ok: false, error: 'unterminated XML declaration', itemCount: 0 }
    i = end + 2
  }
  const stack = []
  let root = ''
  let sawChannel = false
  let itemCount = 0

  while (i < xml.length) {
    const lt = xml.indexOf('<', i)
    if (lt < 0) {
      const text = xml.slice(i)
      if (!text.trim()) break
      if (text.includes('&') && !matchAllEntities(text)) {
        return { ok: false, error: 'unescaped ampersand in text', itemCount }
      }
      break
    }
    if (lt > i) {
      const text = xml.slice(i, lt)
      if (text.includes('&') && !matchAllEntities(text)) {
        return { ok: false, error: 'unescaped ampersand in text', itemCount }
      }
      if (text.includes(']]>')) {
        return { ok: false, error: 'invalid ]]> in text', itemCount }
      }
    }
    i = lt
    if (xml.startsWith('<!--', i)) {
      const end = xml.indexOf('-->', i + 4)
      if (end < 0) return { ok: false, error: 'unterminated comment', itemCount }
      i = end + 3
      continue
    }
    if (xml.startsWith('<![CDATA[', i)) {
      const end = xml.indexOf(']]>', i + 9)
      if (end < 0) return { ok: false, error: 'unterminated CDATA', itemCount }
      i = end + 3
      continue
    }
    if (xml.startsWith('<?', i)) {
      const end = xml.indexOf('?>', i + 2)
      if (end < 0) return { ok: false, error: 'unterminated processing instruction', itemCount }
      i = end + 2
      continue
    }
    if (xml.startsWith('<!', i)) {
      const end = xml.indexOf('>', i + 2)
      if (end < 0) return { ok: false, error: 'unterminated declaration', itemCount }
      i = end + 1
      continue
    }
    // Find tag end, respecting quoted attribute values.
    let j = i + 1
    let quote = ''
    for (; j < xml.length; j++) {
      const ch = xml[j]
      if (quote) {
        if (ch === quote) quote = ''
      } else if (ch === '"' || ch === "'") {
        quote = ch
      } else if (ch === '>') {
        break
      } else if (ch === '<') {
        return { ok: false, error: 'nested < inside tag', itemCount }
      }
    }
    if (j >= xml.length) return { ok: false, error: 'unterminated tag', itemCount }
    const raw = xml.slice(i + 1, j)
    i = j + 1
    if (raw.startsWith('/')) {
      const name = raw.slice(1).trim()
      if (!/^[A-Za-z_][\w:.-]*$/.test(name)) {
        return { ok: false, error: `bad closing tag </${name}>`, itemCount }
      }
      const open = stack.pop()
      if (open !== name) {
        return { ok: false, error: `mismatched closing tag </${name}> for <${open || ''}>`, itemCount }
      }
      continue
    }
    const selfClosing = /\/\s*$/.test(raw)
    const body = selfClosing ? raw.replace(/\/\s*$/, '') : raw
    const nameMatch = /^([A-Za-z_][\w:.-]*)/.exec(body)
    if (!nameMatch) return { ok: false, error: `bad opening tag <${raw}>`, itemCount }
    const name = nameMatch[1]
    const attrs = body.slice(name.length)
    if (!validAttrs(attrs)) {
      return { ok: false, error: `bad attributes in <${name}>`, itemCount }
    }
    if (stack.length === 0) {
      if (root) return { ok: false, error: 'multiple root elements', itemCount }
      root = name
    }
    if (name === 'channel') sawChannel = true
    if (name === 'item') itemCount += 1
    if (!selfClosing) stack.push(name)
  }

  if (stack.length > 0) {
    return { ok: false, error: `unclosed tag <${stack[stack.length - 1]}>`, itemCount }
  }
  if (root !== 'rss') return { ok: false, error: `root element is <${root || ''}>, expected <rss>`, itemCount }
  if (!sawChannel) return { ok: false, error: 'missing <channel>', itemCount }
  if (itemCount === 0) return { ok: false, error: 'feed has no items', itemCount }
  return { ok: true, error: '', itemCount }
}

function matchAllEntities(text) {
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '&') continue
    const rest = text.slice(i)
    const match = ENTITY_RE.exec(rest)
    if (!match) return false
    i += match[0].length - 1
  }
  return true
}

function validAttrs(attrs) {
  let rest = attrs.trim()
  while (rest.length > 0) {
    const match = /^([A-Za-z_][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')\s*/.exec(rest)
    if (!match) return false
    const value = match[3] ?? match[4] ?? ''
    if (value.includes('<') || (value.includes('&') && !matchAllEntities(value))) return false
    rest = rest.slice(match[0].length)
  }
  return true
}


const OPML_GROUPS = [
  ['Outlets', 'outlets'],
  ['Compare', 'pairs'],
  ['Days', 'dates'],
  ['Weekly', 'weeks'],
  ['Countries', 'countries'],
]

function absoluteFeedLink(value) {
  const raw = str(value)
  if (!raw) return ''
  return raw.startsWith('http://') || raw.startsWith('https://') ? raw : `${FEED_SITE_URL}${raw.startsWith('/') ? '' : '/'}${raw}`
}

/**
 * Render every feed in the catalogue as one OPML 2.0 document.
 * Groups: Outlets, Compare, Days, Weekly and Countries. Every feed keeps its
 * catalogue title, xmlUrl and htmlUrl; no feed is dropped.
 */
export function renderOpml(catalog, { now } = {}) {
  const updated = timestamp(catalog?.updatedAt)
  const date = updated ? new Date(updated) : now instanceof Date ? now : new Date()
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '  <head>',
    '    <title>NeutralWire RSS feeds</title>',
    `    <dateCreated>${date.toUTCString()}</dateCreated>`,
    '    <ownerName>NeutralWire</ownerName>',
    '    <docs>http://opml.org/spec2.opml</docs>',
    '  </head>',
    '  <body>',
  ]
  for (const [groupName, key] of OPML_GROUPS) {
    lines.push(`    <outline text="${xmlEscape(groupName)}" title="${xmlEscape(groupName)}">`)
    const feeds = Array.isArray(catalog?.[key]) ? catalog[key] : []
    for (const feed of feeds) {
      if (!feed || typeof feed !== 'object') continue
      const title = str(feed.title) || str(feed.name) || str(feed.humanRange) || 'NeutralWire feed'
      const xmlUrl = absoluteFeedLink(feed.feedPath)
      const htmlUrl = absoluteFeedLink(feed.pagePath)
      if (!xmlUrl || !htmlUrl) continue
      lines.push(
        `      <outline type="rss" text="${xmlEscape(title)}" title="${xmlEscape(title)}" xmlUrl="${xmlEscape(xmlUrl)}" htmlUrl="${xmlEscape(htmlUrl)}"/>`,
      )
    }
    lines.push('    </outline>')
  }
  lines.push('  </body>', '</opml>')
  return `${lines.join('\n')}\n`
}

function decodeXml(value) {
  return String(value ?? '').replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, entity) => {
    if (entity === 'amp') return '&'
    if (entity === 'lt') return '<'
    if (entity === 'gt') return '>'
    if (entity === 'quot') return '"'
    if (entity === 'apos') return "'"
    if (entity.startsWith('#x')) return String.fromCodePoint(parseInt(entity.slice(2), 16))
    if (entity.startsWith('#')) return String.fromCodePoint(parseInt(entity.slice(1), 10))
    return `&${entity};`
  })
}

function parseXmlAttrs(attrs) {
  const out = new Map()
  let rest = attrs.trim()
  while (rest.length > 0) {
    const match = /^([A-Za-z_][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')\s*/.exec(rest)
    if (!match) return null
    out.set(match[1], decodeXml(match[3] ?? match[4] ?? ''))
    rest = rest.slice(match[0].length)
  }
  return out
}

/**
 * Check OPML well-formedness, root version, group outlines and feed outline
 * attributes. Returns { ok, error, feedCount, xmlUrls }.
 */
export function validateOpmlXml(xml) {
  if (typeof xml !== 'string' || xml.trim() === '') {
    return { ok: false, error: 'empty XML document', feedCount: 0, xmlUrls: [] }
  }
  if (!/^<\?xml\s+version=["']1\.0["'][^>]*\?>\s*/.test(xml)) {
    return { ok: false, error: 'missing XML declaration', feedCount: 0, xmlUrls: [] }
  }
  let i = 0
  if (xml.startsWith('\uFEFF')) i = 1
  if (xml.startsWith('<?xml', i)) {
    const end = xml.indexOf('?>', i)
    if (end < 0) return { ok: false, error: 'unterminated XML declaration', feedCount: 0, xmlUrls: [] }
    i = end + 2
  }
  const stack = []
  let root = ''
  let rootAttrs = null
  let sawBody = false
  const xmlUrls = []

  while (i < xml.length) {
    const lt = xml.indexOf('<', i)
    if (lt < 0) {
      const text = xml.slice(i)
      if (!text.trim()) break
      if (text.includes('&') && !matchAllEntities(text)) {
        return { ok: false, error: 'unescaped ampersand in text', feedCount: xmlUrls.length, xmlUrls }
      }
      break
    }
    if (lt > i) {
      const text = xml.slice(i, lt)
      if (text.includes('&') && !matchAllEntities(text)) {
        return { ok: false, error: 'unescaped ampersand in text', feedCount: xmlUrls.length, xmlUrls }
      }
      if (text.includes(']]>')) {
        return { ok: false, error: 'invalid ]]> in text', feedCount: xmlUrls.length, xmlUrls }
      }
    }
    i = lt
    if (xml.startsWith('<!--', i)) {
      const end = xml.indexOf('-->', i + 4)
      if (end < 0) return { ok: false, error: 'unterminated comment', feedCount: xmlUrls.length, xmlUrls }
      i = end + 3
      continue
    }
    if (xml.startsWith('<![CDATA[', i)) {
      const end = xml.indexOf(']]>', i + 9)
      if (end < 0) return { ok: false, error: 'unterminated CDATA', feedCount: xmlUrls.length, xmlUrls }
      i = end + 3
      continue
    }
    if (xml.startsWith('<?', i)) {
      const end = xml.indexOf('?>', i + 2)
      if (end < 0) return { ok: false, error: 'unterminated processing instruction', feedCount: xmlUrls.length, xmlUrls }
      i = end + 2
      continue
    }
    if (xml.startsWith('<!', i)) {
      const end = xml.indexOf('>', i + 2)
      if (end < 0) return { ok: false, error: 'unterminated declaration', feedCount: xmlUrls.length, xmlUrls }
      i = end + 1
      continue
    }
    let j = i + 1
    let quote = ''
    for (; j < xml.length; j++) {
      const ch = xml[j]
      if (quote) {
        if (ch === quote) quote = ''
      } else if (ch === '"' || ch === "'") {
        quote = ch
      } else if (ch === '>') {
        break
      } else if (ch === '<') {
        return { ok: false, error: 'nested < inside tag', feedCount: xmlUrls.length, xmlUrls }
      }
    }
    if (j >= xml.length) return { ok: false, error: 'unterminated tag', feedCount: xmlUrls.length, xmlUrls }
    const raw = xml.slice(i + 1, j)
    i = j + 1
    if (raw.startsWith('/')) {
      const name = raw.slice(1).trim()
      const open = stack.pop()
      if (open !== name) {
        return {
          ok: false,
          error: `mismatched closing tag </${name}> for <${open || ''}>`,
          feedCount: xmlUrls.length,
          xmlUrls,
        }
      }
      continue
    }
    const selfClosing = /\/\s*$/.test(raw)
    const body = selfClosing ? raw.replace(/\/\s*$/, '') : raw
    const nameMatch = /^([A-Za-z_][\w:.-]*)/.exec(body)
    if (!nameMatch) return { ok: false, error: `bad opening tag <${raw}>`, feedCount: xmlUrls.length, xmlUrls }
    const name = nameMatch[1]
    const attrText = body.slice(name.length)
    const attrs = parseXmlAttrs(attrText)
    if (!attrs) {
      return { ok: false, error: `bad attributes in <${name}>`, feedCount: xmlUrls.length, xmlUrls }
    }
    if (stack.length === 0) {
      if (root) return { ok: false, error: 'multiple root elements', feedCount: xmlUrls.length, xmlUrls }
      root = name
      rootAttrs = attrs
    }
    if (name === 'body') sawBody = true
    if (name === 'outline') {
      if (!attrs.get('text') && !attrs.get('title')) {
        return { ok: false, error: 'outline missing text or title', feedCount: xmlUrls.length, xmlUrls }
      }
      if (attrs.get('xmlUrl')) {
        if (!attrs.get('htmlUrl')) {
          return { ok: false, error: `feed outline missing htmlUrl for ${attrs.get('xmlUrl')}`, feedCount: xmlUrls.length, xmlUrls }
        }
        xmlUrls.push(attrs.get('xmlUrl'))
      }
    }
    if (!selfClosing) stack.push(name)
  }

  if (stack.length > 0) {
    return { ok: false, error: `unclosed tag <${stack[stack.length - 1]}>`, feedCount: xmlUrls.length, xmlUrls }
  }
  if (root !== 'opml') return { ok: false, error: `root element is <${root || ''}>, expected <opml>`, feedCount: xmlUrls.length, xmlUrls }
  if (rootAttrs?.get('version') !== '2.0') {
    return { ok: false, error: 'OPML version must be 2.0', feedCount: xmlUrls.length, xmlUrls }
  }
  if (!sawBody) return { ok: false, error: 'missing <body>', feedCount: xmlUrls.length, xmlUrls }
  return { ok: true, error: '', feedCount: xmlUrls.length, xmlUrls }
}

/**
 * Check that the OPML holds exactly the catalogue feeds: no feed missing and
 * no xmlUrl outside the catalogue. Also checks OPML well-formedness.
 */
export function validateOpmlCatalog(xml, catalog) {
  const checked = validateOpmlXml(xml)
  if (!checked.ok) return { ok: false, error: checked.error, feedCount: checked.feedCount }
  const expected = []
  for (const [, key] of OPML_GROUPS) {
    const feeds = Array.isArray(catalog?.[key]) ? catalog[key] : []
    for (const feed of feeds) {
      const url = absoluteFeedLink(feed?.feedPath)
      if (url) expected.push(url)
    }
  }
  const expectedSet = new Set(expected)
  const actualSet = new Set(checked.xmlUrls)
  const missing = expected.filter((url) => !actualSet.has(url))
  if (missing.length > 0) {
    return {
      ok: false,
      error: `OPML is missing ${missing.length} catalogue feed(s): ${missing.slice(0, 3).join(', ')}`,
      feedCount: checked.feedCount,
    }
  }
  const extra = checked.xmlUrls.filter((url) => !expectedSet.has(url))
  if (extra.length > 0) {
    return {
      ok: false,
      error: `OPML has ${extra.length} xmlUrl(s) not in the catalogue: ${extra.slice(0, 3).join(', ')}`,
      feedCount: checked.feedCount,
    }
  }
  if (actualSet.size !== checked.xmlUrls.length || checked.feedCount !== expectedSet.size) {
    return {
      ok: false,
      error: `OPML has ${checked.feedCount} feed outline(s), expected ${expectedSet.size} unique catalogue feed(s)`,
      feedCount: checked.feedCount,
    }
  }
  return { ok: true, error: '', feedCount: checked.feedCount }
}
