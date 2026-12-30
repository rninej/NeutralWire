/**
 * tools.mjs — tool logic for the NeutralWire MCP server.
 * Reads the public static JSON files at neutralwire.org:
 *  - /data/open-data.json      (outlets and story summaries)
 *  - /data/stories/<id>.json   (one story, with article headlines)
 *  - /data/outlet-slugs.json   (outlet id -> /outlet/<slug>)
 */

export const SITE_URL = 'https://neutralwire.org'
export const METHOD_URL = `${SITE_URL}/method/`
export const ATTRIBUTION = 'Source: NeutralWire (neutralwire.org)'
export const BIAS_NOTE =
  "Bias labels are NeutralWire's own ratings. They describe an outlet's general editorial stance, not the facts of a story, and they are editorial judgements, not facts. Read the method: https://neutralwire.org/method/"

export const TOOL_DEFINITIONS = [
  {
    name: 'find_story',
    description:
      "Search NeutralWire stories by keyword, topic or date. Returns story title, summary, dates, topic, outlet count, lean counts and the neutralwire.org story link. Bias labels are NeutralWire's own ratings; read https://neutralwire.org/method/.",
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description:
            'Keyword or phrase to match in story headlines. All words must appear. Leave empty to list recent stories.',
        },
        date: {
          type: 'string',
          description:
            'Optional UTC day in YYYY-MM-DD form. Keeps stories last seen on that day.',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 10,
          description: 'Maximum number of stories to return (default 5).',
        },
      },
    },
  },
  {
    name: 'compare_coverage',
    description:
      "Show how left, centre and right outlets cover one NeutralWire story. Returns each outlet with its NeutralWire leaning and headline, grouped by side, plus the story link and lean split. Bias labels are NeutralWire's own ratings; read https://neutralwire.org/method/.",
    inputSchema: {
      type: 'object',
      properties: {
        story: {
          type: 'string',
          description:
            'A NeutralWire story id (for example a101x5em) or a story page URL (https://neutralwire.org/story/a101x5em).',
        },
      },
      required: ['story'],
    },
  },
  {
    name: 'outlet_bias',
    description:
      "Look up an outlet's NeutralWire bias label, country and outlet page link. Accepts an outlet name or slug (for example 'BBC News', 'bbc-news' or 'bbc'). Bias labels are NeutralWire's own ratings; read https://neutralwire.org/method/.",
    inputSchema: {
      type: 'object',
      properties: {
        outlet: {
          type: 'string',
          description: "Outlet name, id or slug, for example 'BBC News' or 'bbc-news'.",
        },
      },
      required: ['outlet'],
    },
  },
  {
    name: 'blindspots',
    description:
      "Find NeutralWire stories where one side has little or no coverage. A blindspot has at least 80% of its labelled outlets from one side (left or right) and at least 2 labelled outlets. Filter by topic keyword, UTC day or dominant side. Bias labels are NeutralWire's own ratings; read https://neutralwire.org/method/.",
    inputSchema: {
      type: 'object',
      properties: {
        topic: {
          type: 'string',
          description: 'Optional keyword or phrase to match in story headlines.',
        },
        date: {
          type: 'string',
          description:
            'Optional UTC day in YYYY-MM-DD form. Keeps stories last seen on that day.',
        },
        side: {
          type: 'string',
          enum: ['left', 'right'],
          description:
            "Optional dominant side. 'left' means left-leaning outlets cover the story and the right has little coverage; 'right' means the opposite.",
        },
        minOutlets: {
          type: 'integer',
          minimum: 2,
          maximum: 10,
          description: 'Minimum number of labelled outlets in the story (default 2).',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 20,
          description: 'Maximum number of stories to return (default 10).',
        },
      },
    },
  },
]

const BLINDSPOT_THRESHOLD = 0.8
const GENERIC_TOPICS = new Set(['top', 'local', 'mycountry', 'relevant', 'all'])

function failure(message, hint, extra = {}) {
  return {
    error: message,
    hint,
    biasNote: BIAS_NOTE,
    methodUrl: METHOD_URL,
    ...extra,
  }
}

function fromError(err, extra = {}) {
  const message =
    err?.name === 'NeutralWireError'
      ? err.message
      : `Could not read NeutralWire data: ${err?.message || String(err)}`
  return failure(message, 'Check the network connection to neutralwire.org and try again.', extra)
}

function success(payload) {
  return {
    ...payload,
    biasNote: BIAS_NOTE,
    methodUrl: METHOD_URL,
    attribution: ATTRIBUTION,
  }
}

function toMs(value) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : null
}

function isoFromMs(value) {
  const ms = toMs(value)
  return ms === null ? null : new Date(ms).toISOString()
}

function utcDay(value) {
  const ms = toMs(value)
  return ms === null ? null : new Date(ms).toISOString().slice(0, 10)
}

function cleanCount(value) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

function normalizeCounts(counts) {
  return {
    left: cleanCount(counts?.left),
    center: cleanCount(counts?.center),
    right: cleanCount(counts?.right),
  }
}

function leanLabel(rating) {
  const value = String(rating || '').toLowerCase()
  if (value === 'left') return 'left'
  if (value === 'right') return 'right'
  if (value === 'center' || value === 'centre') return 'centre'
  return null
}

/** Rounding rule from NeutralWire /method: largest remainder, sums to 100. */
function splitPercentages(counts) {
  const clean = normalizeCounts(counts)
  const total = clean.left + clean.center + clean.right
  const percents = { left: 0, center: 0, right: 0 }
  if (total === 0) return percents
  const parts = ['left', 'center', 'right'].map((lean, order) => {
    const exact = (clean[lean] / total) * 100
    const floor = Math.floor(exact)
    return { lean, order, floor, count: clean[lean], remainder: exact - floor }
  })
  let used = parts.reduce((sum, part) => sum + part.floor, 0)
  const ranked = [...parts].sort(
    (a, b) => b.remainder - a.remainder || b.count - a.count || a.order - b.order,
  )
  let index = 0
  while (used < 100) {
    ranked[index % ranked.length].floor += 1
    used += 1
    index += 1
  }
  for (const part of parts) percents[part.lean] = part.floor
  return percents
}

/**
 * Story lean shares on NeutralWire's /method rule: one mention per lean
 * present among the story's outlets, converted from center to centre.
 */
function storyShares(counts) {
  const clean = normalizeCounts(counts)
  const mentions = {
    left: clean.left > 0 ? 1 : 0,
    center: clean.center > 0 ? 1 : 0,
    right: clean.right > 0 ? 1 : 0,
  }
  const pct = splitPercentages(mentions)
  return { left: pct.left, centre: pct.center, right: pct.right }
}

function outputCounts(counts) {
  const clean = normalizeCounts(counts)
  return { left: clean.left, centre: clean.center, right: clean.right }
}

function parseDateArg(value) {
  if (value === undefined || value === null || value === '') return { ok: true, date: null }
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return {
      ok: false,
      message: 'The date must be in YYYY-MM-DD form, for example 2026-12-30.',
    }
  }
  const date = value.trim()
  const parsed = new Date(`${date}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    return { ok: false, message: `"${date}" is not a real calendar date.` }
  }
  return { ok: true, date }
}

function clampInt(value, fallback, min, max) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.floor(n)))
}

function normalizeName(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function slugify(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function pickTopic(articles) {
  if (!Array.isArray(articles)) return null
  const counts = new Map()
  for (const article of articles) {
    const category = String(article?.category || '').trim().toLowerCase()
    if (!category) continue
    counts.set(category, (counts.get(category) || 0) + 1)
  }
  if (counts.size === 0) return null
  const ranked = [...counts.entries()].sort((a, b) => {
    const aGeneric = GENERIC_TOPICS.has(a[0]) ? 1 : 0
    const bGeneric = GENERIC_TOPICS.has(b[0]) ? 1 : 0
    if (aGeneric !== bGeneric) return aGeneric - bGeneric
    return b[1] - a[1] || a[0].localeCompare(b[0])
  })
  return ranked[0][0]
}

async function loadStoryDetails(client, id) {
  try {
    const raw = await client.getStory(id)
    const topic = raw?.topic || raw
    if (!topic || typeof topic !== 'object') return null
    const summary =
      typeof topic.summary === 'string' && topic.summary.trim()
        ? topic.summary.trim()
        : typeof raw?.storedSummary === 'string' && raw.storedSummary.trim()
          ? raw.storedSummary.trim()
          : null
    return {
      summary,
      topic: pickTopic(topic.articles),
      firstSeen: toMs(topic.firstSeen),
      latestSeen: toMs(topic.latestSeen),
      articles: Array.isArray(topic.articles) ? topic.articles : [],
    }
  } catch {
    return null
  }
}

function snapshotInfo(data) {
  return {
    stories: typeof data?.storyCount === 'number' ? data.storyCount : null,
    outlets: typeof data?.outletCount === 'number' ? data.outletCount : null,
    updatedAt: data?.snapshotUpdatedAt || data?.generatedAt || null,
  }
}

export async function findStory(client, args = {}) {
  const query = typeof args.query === 'string' ? args.query.trim() : ''
  const limit = clampInt(args.limit, 5, 1, 10)
  const dateCheck = parseDateArg(args.date)
  if (!dateCheck.ok) {
    return failure(dateCheck.message, 'Use a UTC date like 2026-12-30, or leave date out.')
  }
  const date = dateCheck.date

  let data
  try {
    data = await client.getOpenData()
  } catch (err) {
    return fromError(err)
  }
  const stories = Array.isArray(data?.stories) ? data.stories : []
  if (stories.length === 0) {
    return failure(
      'NeutralWire open data has no stories in this snapshot.',
      'Try again later or open https://neutralwire.org/.',
    )
  }

  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  const matchScore = (story) => {
    const title = String(story?.title || '').toLowerCase()
    let score = 0
    for (const term of terms) {
      const first = title.indexOf(term)
      if (first < 0) return -1
      score += title.split(term).length - 1
    }
    return score
  }

  const filtered = stories.filter((story) => {
    if (!story || typeof story !== 'object' || !story.id) return false
    if (terms.length && matchScore(story) < 0) return false
    if (date && utcDay(story.latestSeen) !== date) return false
    return true
  })

  if (terms.length) {
    filtered.sort((a, b) => {
      const byScore = matchScore(b) - matchScore(a)
      if (byScore !== 0) return byScore
      const byOutlets = cleanCount(b.outletCount) - cleanCount(a.outletCount)
      if (byOutlets !== 0) return byOutlets
      return (toMs(b.latestSeen) || 0) - (toMs(a.latestSeen) || 0)
    })
  } else {
    filtered.sort(
      (a, b) => (toMs(b.latestSeen) || 0) - (toMs(a.latestSeen) || 0),
    )
  }

  const picked = filtered.slice(0, limit)
  const results = await Promise.all(
    picked.map(async (story) => {
      const details = await loadStoryDetails(client, story.id)
      const counts = outputCounts(story.counts)
      const firstSeen = details?.firstSeen ?? null
      const latestSeen = details?.latestSeen ?? toMs(story.latestSeen)
      return {
        id: story.id,
        title: story.title || '',
        summary: details?.summary ?? null,
        topic: details?.topic ?? null,
        dates: {
          firstSeen: isoFromMs(firstSeen),
          latestSeen: isoFromMs(latestSeen),
          date: utcDay(latestSeen),
        },
        outletCount:
          typeof story.outletCount === 'number'
            ? story.outletCount
            : counts.left + counts.centre + counts.right,
        counts,
        shares: storyShares(story.counts),
        url: story.url || `${SITE_URL}/story/${encodeURIComponent(story.id)}`,
      }
    }),
  )

  return success({
    query: query || null,
    date,
    matched: filtered.length,
    count: results.length,
    results,
    snapshot: snapshotInfo(data),
  })
}

function extractStoryId(raw) {
  if (typeof raw !== 'string') return null
  const text = raw.trim()
  if (!text) return null
  let candidate = text
  const urlMatch = text.match(/\/story\/([^/?#]+)/i)
  if (urlMatch) candidate = urlMatch[1]
  try {
    candidate = decodeURIComponent(candidate)
  } catch {
    return null
  }
  return /^[A-Za-z0-9_-]+$/.test(candidate) ? candidate : null
}

export async function compareCoverage(client, args = {}) {
  const raw = typeof args.story === 'string' ? args.story.trim() : ''
  if (!raw) {
    return failure(
      'Give a NeutralWire story id or story URL.',
      'Example: story "a101x5em" or "https://neutralwire.org/story/a101x5em". Use find_story to find an id.',
    )
  }
  const id = extractStoryId(raw)
  if (!id) {
    return failure(
      `"${raw}" is not a NeutralWire story id or story URL.`,
      'Story ids use letters, numbers, dash and underscore. Example: https://neutralwire.org/story/a101x5em',
    )
  }

  let rawStory
  try {
    rawStory = await client.getStory(id)
  } catch (err) {
    return fromError(err, { story: raw })
  }
  if (!rawStory) {
    return failure(
      `Unknown story id "${id}" in the NeutralWire snapshot.`,
      'The story may be older than the current snapshot. Use find_story to find a current story id.',
      { story: raw },
    )
  }
  const topic = rawStory.topic || rawStory
  if (!topic || typeof topic !== 'object') {
    return failure(
      `The NeutralWire story file for "${id}" has an unexpected shape.`,
      'Open the story on https://neutralwire.org/ or use find_story.',
      { story: raw },
    )
  }

  const articles = Array.isArray(topic.articles) ? topic.articles : []
  const seen = new Set()
  const groups = { left: [], centre: [], right: [] }
  const unrated = []
  const outlets = []
  const counts = { left: 0, center: 0, right: 0 }

  for (const article of articles) {
    if (!article || typeof article !== 'object') continue
    const sourceId = String(article.sourceId || '').trim()
    const name = String(article.sourceName || sourceId || 'Unknown outlet').trim()
    const key = sourceId || normalizeName(name)
    if (!key || seen.has(key)) continue
    seen.add(key)
    const leaning = leanLabel(article.leaning)
    const entry = {
      name,
      id: sourceId || null,
      leaning: leaning || 'unrated',
      headline: String(article.title || '').trim() || null,
      articleUrl: String(article.link || '').trim() || null,
      outletUrl: null,
    }
    outlets.push(entry)
    if (leaning) {
      counts[leaning === 'centre' ? 'center' : leaning] += 1
      groups[leaning].push(entry)
    } else {
      unrated.push(entry)
    }
  }

  const summary =
    typeof topic.summary === 'string' && topic.summary.trim()
      ? topic.summary.trim()
      : typeof rawStory.storedSummary === 'string' && rawStory.storedSummary.trim()
        ? rawStory.storedSummary.trim()
        : null
  const latestSeen = toMs(topic.latestSeen)
  const firstSeen = toMs(topic.firstSeen)

  return success({
    story: {
      id,
      title: topic.title || '',
      summary,
      topic: pickTopic(articles),
      dates: {
        firstSeen: isoFromMs(firstSeen),
        latestSeen: isoFromMs(latestSeen),
        date: utcDay(latestSeen),
      },
      url: `${SITE_URL}/story/${encodeURIComponent(id)}`,
    },
    outletCount: outlets.length,
    counts: outputCounts(counts),
    shares: storyShares(counts),
    leanGroups: {
      left: { count: groups.left.length, outlets: groups.left },
      centre: { count: groups.centre.length, outlets: groups.centre },
      right: { count: groups.right.length, outlets: groups.right },
    },
    unrated,
    outlets,
  })
}

export async function outletBias(client, args = {}) {
  const raw = typeof args.outlet === 'string' ? args.outlet.trim() : ''
  if (!raw) {
    return failure(
      'Give an outlet name or slug.',
      "Example: outlet \"BBC News\" or \"bbc-news\". See all outlets at https://neutralwire.org/outlets/.",
    )
  }

  let data
  try {
    data = await client.getOpenData()
  } catch (err) {
    return fromError(err)
  }
  const outlets = Array.isArray(data?.outlets) ? data.outlets : []
  if (outlets.length === 0) {
    return failure(
      'NeutralWire open data has no outlets in this snapshot.',
      'Try again later or open https://neutralwire.org/outlets/.',
    )
  }
  let slugData = null
  try {
    slugData = await client.getOutletSlugs()
  } catch {
    slugData = null
  }

  const target = normalizeName(raw)
  const targetSlug = slugify(raw)
  let slugOutletId = ''
  if (slugData && typeof slugData === 'object') {
    for (const [id, slug] of Object.entries(slugData.byId || {})) {
      if (slug === targetSlug) {
        slugOutletId = id
        break
      }
    }
    if (!slugOutletId) {
      for (const [name, slug] of Object.entries(slugData.byName || {})) {
        if (slug === targetSlug && normalizeName(name) === target) {
          const found = outlets.find((o) => normalizeName(o?.name) === normalizeName(name))
          if (found) slugOutletId = String(found.id || '')
          break
        }
      }
    }
  }

  const exact = outlets.filter((outlet) => {
    if (!outlet || typeof outlet !== 'object') return false
    return (
      normalizeName(outlet.id) === target ||
      normalizeName(outlet.name) === target ||
      slugify(outlet.name) === targetSlug ||
      (slugOutletId && String(outlet.id) === slugOutletId)
    )
  })

  let matches = exact
  let matchedBy = 'exact'
  if (matches.length === 0 && target.length >= 2) {
    matches = outlets.filter((outlet) => {
      if (!outlet || typeof outlet !== 'object') return false
      const name = normalizeName(outlet.name)
      const id = normalizeName(outlet.id)
      return name.includes(target) || id.includes(target) || target.includes(name)
    })
    matchedBy = 'partial'
  }
  if (matches.length === 0) {
    return failure(
      `Unknown outlet "${raw}" in the NeutralWire outlet list.`,
      'Use a name or slug from https://neutralwire.org/outlets/.',
    )
  }
  if (matches.length > 1) {
    const candidates = matches.slice(0, 8).map((outlet) => ({
      name: outlet.name,
      id: outlet.id || null,
      slug:
        slugData?.byId?.[outlet.id] ||
        slugData?.byName?.[normalizeName(outlet.name)] ||
        slugify(outlet.name),
      leaning: leanLabel(outlet.rating),
    }))
    return failure(
      `"${raw}" matches more than one outlet.`,
      'Call outlet_bias again with a full outlet name or slug from the candidates.',
      { candidates },
    )
  }

  const outlet = matches[0]
  const slug =
    (slugData?.byId && slugData.byId[outlet.id]) ||
    (slugData?.byName && slugData.byName[normalizeName(outlet.name)]) ||
    slugify(outlet.name) ||
    'outlet'
  const leaning = leanLabel(outlet.rating)

  return success({
    outlet: {
      id: outlet.id || null,
      name: outlet.name || raw,
      leaning: leaning || (outlet.rating || null),
      country: outlet.country || null,
      homepage: outlet.homepage || null,
      url: `${SITE_URL}/outlet/${encodeURIComponent(slug)}`,
    },
    matchedBy,
  })
}

export async function blindspots(client, args = {}) {
  const topic = typeof args.topic === 'string' ? args.topic.trim() : ''
  const dateCheck = parseDateArg(args.date)
  if (!dateCheck.ok) {
    return failure(dateCheck.message, 'Use a UTC date like 2026-12-30, or leave date out.')
  }
  const date = dateCheck.date
  const side = args.side === undefined || args.side === null || args.side === '' ? null : String(args.side).toLowerCase()
  if (side && side !== 'left' && side !== 'right') {
    return failure(
      'The side must be "left" or "right".',
      "'left' means left-leaning outlets dominate and the right has little coverage; 'right' means the opposite.",
    )
  }
  const limit = clampInt(args.limit, 10, 1, 20)
  const minOutlets = clampInt(args.minOutlets, 2, 2, 10)

  let data
  try {
    data = await client.getOpenData()
  } catch (err) {
    return fromError(err)
  }
  const stories = Array.isArray(data?.stories) ? data.stories : []
  if (stories.length === 0) {
    return failure(
      'NeutralWire open data has no stories in this snapshot.',
      'Try again later or open https://neutralwire.org/blindspots/.',
    )
  }

  const terms = topic.toLowerCase().split(/\s+/).filter(Boolean)
  const found = []
  for (const story of stories) {
    if (!story || typeof story !== 'object' || !story.id) continue
    const title = String(story.title || '')
    if (terms.length) {
      const lower = title.toLowerCase()
      if (!terms.every((term) => lower.includes(term))) continue
    }
    if (date && utcDay(story.latestSeen) !== date) continue
    const counts = normalizeCounts(story.counts)
    const total = counts.left + counts.center + counts.right
    if (total < minOutlets) continue
    const leftShare = counts.left / total
    const rightShare = counts.right / total
    let dominantSide = null
    let littleCoverageSide = null
    let littleShare = 0
    if (leftShare >= BLINDSPOT_THRESHOLD) {
      dominantSide = 'left'
      littleCoverageSide = 'right'
      littleShare = Math.round(rightShare * 100)
    } else if (rightShare >= BLINDSPOT_THRESHOLD) {
      dominantSide = 'right'
      littleCoverageSide = 'left'
      littleShare = Math.round(leftShare * 100)
    }
    if (!dominantSide) continue
    if (side && dominantSide !== side) continue
    found.push({
      id: story.id,
      title,
      url: story.url || `${SITE_URL}/story/${encodeURIComponent(story.id)}`,
      dates: { date: utcDay(story.latestSeen), latestSeen: isoFromMs(story.latestSeen) },
      outletCount:
        typeof story.outletCount === 'number' ? story.outletCount : total,
      counts: outputCounts(counts),
      shares: storyShares(counts),
      dominantSide,
      littleCoverageSide,
      littleCoverageSharePercent: littleShare,
    })
  }

  found.sort((a, b) => {
    if (a.littleCoverageSharePercent !== b.littleCoverageSharePercent) {
      return a.littleCoverageSharePercent - b.littleCoverageSharePercent
    }
    return (
      (toMs(b.dates.latestSeen) || 0) - (toMs(a.dates.latestSeen) || 0) ||
      a.id.localeCompare(b.id)
    )
  })

  return success({
    filters: { topic: topic || null, date, side, minOutlets },
    rule: 'A blindspot has at least 80% of its labelled outlets from one side (left or right) and at least 2 labelled outlets. littleCoverageSharePercent is the share of outlets on the other side.',
    matched: found.length,
    count: Math.min(found.length, limit),
    results: found.slice(0, limit),
    snapshot: snapshotInfo(data),
  })
}

export async function callTool(client, name, args = {}) {
  const safeArgs = args && typeof args === 'object' ? args : {}
  try {
    switch (name) {
      case 'find_story':
        return await findStory(client, safeArgs)
      case 'compare_coverage':
        return await compareCoverage(client, safeArgs)
      case 'outlet_bias':
        return await outletBias(client, safeArgs)
      case 'blindspots':
        return await blindspots(client, safeArgs)
      default:
        return {
          error: `Unknown tool "${String(name)}".`,
          hint: 'Available tools: find_story, compare_coverage, outlet_bias, blindspots.',
          biasNote: BIAS_NOTE,
          methodUrl: METHOD_URL,
        }
    }
  } catch (err) {
    return failure(
      `Unexpected error: ${err?.message || String(err)}`,
      'Try again. If the problem continues, report it at https://github.com/rninej/NeutralWire/issues.',
    )
  }
}
