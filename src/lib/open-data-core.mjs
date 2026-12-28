/**
 * open-data-core.mjs — pure helpers for the /data open-data download.
 * Kept free of Next/Node imports so it can be used by the build script and
 * unit-tested with bun test.
 */

export const OPEN_DATA_SITE = 'https://neutralwire.org'
export const OPEN_DATA_ATTRIBUTION = 'Source: NeutralWire (neutralwire.org)'
export const OPEN_DATA_LICENSE = {
  data: 'CC BY 4.0',
  dataUrl: 'https://creativecommons.org/licenses/by/4.0/',
  code: 'MIT',
  note:
    "The CC BY 4.0 licence covers NeutralWire's data: outlet labels, story grouping and counts. " +
    'Headlines and links point to the publishers and stay their property.',
}
export const OPEN_DATA_RATING = {
  values: ['left', 'center', 'right'],
  meaning:
    'Each outlet gets one label for its general editorial lean: left, centre (center in the JSON) or right. ' +
    'The label describes the outlet, not the truth of a story.',
  method:
    'Labels are set by hand in src/lib/news-sources.ts in the NeutralWire repository. ' +
    'They are roughly calibrated against public AllSides and Media Bias/Fact Check ratings. ' +
    'They are best-effort estimates, not authoritative.',
  judgement:
    'A label is an editorial judgement, not a fact. People can and do disagree. ' +
    'Anyone can open an issue in the repository to argue for a change.',
}

const VALID_RATINGS = new Set(['left', 'center', 'right'])

function readQuoted(text, quoteIndex) {
  const quote = text[quoteIndex]
  let value = ''
  for (let i = quoteIndex + 1; i < text.length; i++) {
    const ch = text[i]
    if (ch === '\\') {
      value += text[i + 1] ?? ''
      i++
      continue
    }
    if (ch === quote) return { value, end: i }
    value += ch
  }
  return null
}

function commentEnd(text, i) {
  if (text[i] !== '/') return -1
  if (text[i + 1] === '/') {
    const nl = text.indexOf('\n', i + 2)
    return nl < 0 ? text.length : nl + 1
  }
  if (text[i + 1] === '*') {
    const close = text.indexOf('*/', i + 2)
    return close < 0 ? text.length : close + 2
  }
  return -1
}

function stripComments(text) {
  let out = ''
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '/' && (text[i + 1] === '/' || text[i + 1] === '*')) {
      const end = commentEnd(text, i)
      out += ' '
      i = end - 1
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const q = readQuoted(text, i)
      if (q) {
        out += text.slice(i, q.end + 1)
        i = q.end
        continue
      }
    }
    out += ch
  }
  return out
}

function findMatching(text, openIndex) {
  const open = text[openIndex]
  const close = open === '[' ? ']' : '}'
  let depth = 0
  for (let i = openIndex; i < text.length; i++) {
    const ch = text[i]
    if (ch === '/' && (text[i + 1] === '/' || text[i + 1] === '*')) {
      i = commentEnd(text, i) - 1
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const q = readQuoted(text, i)
      if (!q) return -1
      i = q.end
      continue
    }
    if (ch === open) depth++
    else if (ch === close) {
      depth--
      if (depth === 0) return i
    }
  }
  return -1
}

function readProp(block, key) {
  const re = new RegExp(`(?:^|[\\s,{])${key}\\s*:\\s*`)
  const m = re.exec(block)
  if (!m) return ''
  const idx = m.index + m[0].length
  const ch = block[idx]
  if (ch !== "'" && ch !== '"') return ''
  const q = readQuoted(block, idx)
  return q ? q.value : ''
}

/**
 * Parse the NEWS_SOURCES array out of src/lib/news-sources.ts without
 * importing TypeScript. Returns one object per outlet with its label.
 * @param {unknown} sourceText
 * @returns {{ id: string, name: string, homepage: string, country: string, rating: string }[]}
 */
export function parseNewsSources(sourceText) {
  if (typeof sourceText !== 'string') return []
  const marker = sourceText.indexOf('NEWS_SOURCES')
  if (marker < 0) return []
  const equals = sourceText.indexOf('=', marker)
  if (equals < 0) return []
  const openIndex = sourceText.indexOf('[', equals)
  if (openIndex < 0) return []
  const closeIndex = findMatching(sourceText, openIndex)
  if (closeIndex < 0) return []
  const arrayBody = sourceText.slice(openIndex + 1, closeIndex)

  const outlets = []
  let i = 0
  while (i < arrayBody.length) {
    if (arrayBody[i] === '/' && (arrayBody[i + 1] === '/' || arrayBody[i + 1] === '*')) {
      i = commentEnd(arrayBody, i)
      continue
    }
    if (arrayBody[i] !== '{') {
      i++
      continue
    }
    const end = findMatching(arrayBody, i)
    if (end < 0) break
    const block = stripComments(arrayBody.slice(i + 1, end))
    const id = readProp(block, 'id')
    const name = readProp(block, 'name')
    const rating = readProp(block, 'leaning')
    if (id && name && VALID_RATINGS.has(rating)) {
      outlets.push({
        id,
        name,
        homepage: readProp(block, 'homepage'),
        country: readProp(block, 'country'),
        rating,
      })
    }
    i = end + 1
  }
  return outlets
}

function normalizeName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Build the open-data document from parsed outlets and story snapshots.
 * Each story lists its outlets with the rating label for that outlet.
 * @param {{
 *   sources?: { id?: string, name?: string, homepage?: string, country?: string, rating?: string }[],
 *   stories?: unknown[],
 *   generatedAt?: string,
 *   snapshotUpdatedAt?: string
 * }} [options]
 */
export function buildOpenData({
  sources = [],
  stories = [],
  generatedAt = new Date().toISOString(),
  snapshotUpdatedAt = '',
} = {}) {
  const sourceById = new Map()
  const sourceByName = new Map()
  const outlets = []
  for (const source of sources) {
    if (!source || !source.id || !source.name || !VALID_RATINGS.has(source.rating)) {
      continue
    }
    if (sourceById.has(source.id)) continue
    const entry = {
      id: source.id,
      name: source.name,
      rating: source.rating,
      homepage: source.homepage || '',
      country: source.country || '',
    }
    outlets.push(entry)
    sourceById.set(entry.id, entry)
    const key = normalizeName(entry.name)
    if (key && !sourceByName.has(key)) sourceByName.set(key, entry)
  }

  const storyList = []
  for (const item of stories) {
    const topic = item?.topic || item
    const id = String(item?.id || topic?.topicId || '').trim()
    const title = String(topic?.title || '').trim()
    if (!id || !title) continue

    const seen = new Set()
    const storyOutlets = []
    const counts = { left: 0, center: 0, right: 0 }
    for (const article of topic.articles || []) {
      if (!article || typeof article !== 'object') continue
      const sourceId = String(article.sourceId || '').trim()
      const name = String(article.sourceName || '').trim()
      if (!sourceId && !name) continue
      const key = sourceId || normalizeName(name)
      if (seen.has(key)) continue
      seen.add(key)

      const known = sourceById.get(sourceId) || sourceByName.get(normalizeName(name))
      const articleRating = VALID_RATINGS.has(article.leaning) ? article.leaning : ''
      const rating = articleRating || known?.rating || null
      if (rating) counts[rating]++
      storyOutlets.push({
        id: known?.id || sourceId || '',
        name: known?.name || name || sourceId,
        rating,
        url: String(article.link || ''),
      })
    }

    storyList.push({
      id,
      title,
      url: `${OPEN_DATA_SITE}/story/${encodeURIComponent(id)}`,
      latestSeen: Number.isFinite(topic.latestSeen) ? topic.latestSeen : null,
      outletCount: storyOutlets.length,
      counts,
      outlets: storyOutlets,
    })
  }

  return {
    name: 'NeutralWire open data',
    description:
      'News outlet ratings and story coverage from NeutralWire. Each outlet has a left, centre or right label, and each story lists the outlets that covered it with that label.',
    site: OPEN_DATA_SITE,
    generatedAt,
    snapshotUpdatedAt: snapshotUpdatedAt || '',
    license: OPEN_DATA_LICENSE,
    attribution: OPEN_DATA_ATTRIBUTION,
    rating: OPEN_DATA_RATING,
    outletCount: outlets.length,
    storyCount: storyList.length,
    outlets,
    stories: storyList,
  }
}
