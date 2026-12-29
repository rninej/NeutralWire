/**
 * hubs-core.mjs — pure builders for /countries/, /country/<slug>/,
 * /topics/ and /topic/<slug>/ plus static country RSS feeds.
 *
 * All counts come from the same snapshot as open-data, the comparison pages
 * and the existing feeds. No Next or Firebase imports so this module can run
 * inside scripts/build-open-data.mjs and unit tests.
 */

export const HUB_SITE_URL = 'https://neutralwire.org'
export const HUB_STORY_LIMIT = 10
export const HUB_WIDEST_LIMIT = 5
export const HUB_COMPARE_LIMIT = 5
export const HUB_COUNTRY_FEED_LIMIT = 30

export const HUB_LEANS = ['left', 'center', 'right']
export const HUB_LEAN_LABELS = { left: 'Left', center: 'Centre', right: 'Right' }

const VALID_RATINGS = new Set(HUB_LEANS)
const STORY_ID_RE = /^[A-Za-z0-9_-]+$/

/** Display names for the country codes used by the outlet registry. */
export const COUNTRY_NAMES = {
  AE: 'United Arab Emirates',
  AU: 'Australia',
  CA: 'Canada',
  DE: 'Germany',
  FR: 'France',
  HK: 'Hong Kong',
  IN: 'India',
  JP: 'Japan',
  QA: 'Qatar',
  RU: 'Russia',
  UK: 'UK',
  US: 'US',
}

/** Labels for categories found in the story snapshots and custom topics. */
export const TOPIC_LABELS = {
  top: 'Top stories',
  world: 'World',
  local: 'Local',
  mycountry: 'My country',
  politics: 'Politics',
  sports: 'Sports',
  business: 'Business',
  technology: 'Technology',
  science: 'Science',
  health: 'Health',
  'custom:stock-markets': 'Stock markets',
  'custom:artificial-intelligence': 'Artificial intelligence',
}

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

function normalizeLeaning(value) {
  const v = str(value).toLowerCase()
  if (v === 'left' || v === 'center' || v === 'centre' || v === 'right') {
    return v === 'centre' ? 'center' : v
  }
  return null
}

/** Merge GB into UK so the outlet registry has one United Kingdom hub. */
export function canonicalCountry(value) {
  const code = str(value).toUpperCase()
  if (!code) return ''
  return code === 'GB' ? 'UK' : code
}

export function countrySlug(code) {
  return canonicalCountry(code).toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'unknown'
}

function topicSlug(category) {
  return str(category)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function topicLabel(category) {
  const key = str(category).toLowerCase()
  if (TOPIC_LABELS[key]) return TOPIC_LABELS[key]
  const cleaned = key.replace(/^custom:/, '').replace(/[-_]+/g, ' ').trim()
  if (!cleaned) return 'Topic'
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
}

function slugifyOutletName(name) {
  const base = str(name)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return base || 'outlet'
}

export function buildOutletSlugMap(outlets) {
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
    const leaning = normalizeLeaning(source.rating ?? source.leaning)
    if (!leaning) continue
    seen.add(key)
    out.push({
      id,
      name,
      leaning,
      label: HUB_LEAN_LABELS[leaning],
      homepage: str(source.homepage),
      countryCode: canonicalCountry(source.country),
    })
  }
  return out
}

function leanPercent(count, total) {
  return total > 0 ? Math.round((count / total) * 100) : 0
}

function spreadOf(counts) {
  return Math.max(...HUB_LEANS.map((lean) => counts?.[lean] || 0)) -
    Math.min(...HUB_LEANS.map((lean) => counts?.[lean] || 0))
}

function totalOf(counts) {
  return HUB_LEANS.reduce((sum, lean) => sum + (counts?.[lean] || 0), 0)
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

function normalizeStory(raw, outletById, outletByName) {
  if (!raw || typeof raw !== 'object') return null
  const id = str(raw.id)
  const title = str(raw.title)
  if (!id || !STORY_ID_RE.test(id) || !title) return null
  const latestSeen = timestamp(raw.latestSeen)
  if (!latestSeen) return null

  const paired = new Map()
  for (const item of Array.isArray(raw.outlets) ? raw.outlets : []) {
    if (!item || typeof item !== 'object') continue
    const itemId = str(item.id).toLowerCase()
    const itemName = normalizeKey(item.name)
    const known =
      (itemId ? outletById.get(itemId) : undefined) ||
      (itemName ? outletByName.get(itemName) : undefined)
    const key = known ? `id:${known.id.toLowerCase()}` : itemId ? `id:${itemId}` : itemName ? `name:${itemName}` : ''
    if (!key || paired.has(key)) continue
    const rating = normalizeLeaning(item.rating) || known?.leaning || null
    paired.set(key, {
      id: known?.id || str(item.id),
      name: known?.name || str(item.name),
      leaning: rating,
      known: Boolean(known),
      knownId: known?.id || '',
    })
  }

  const outlets = [...paired.values()]
  const computed = { left: 0, center: 0, right: 0 }
  for (const outlet of outlets) {
    if (outlet.leaning) computed[outlet.leaning] += 1
  }
  const stored = raw.counts && typeof raw.counts === 'object' ? raw.counts : null
  let counts = computed
  if (!HUB_LEANS.some((lean) => computed[lean] > 0) && stored) {
    const fallback = { left: 0, center: 0, right: 0 }
    for (const lean of HUB_LEANS) {
      const n = Number(stored[lean])
      if (Number.isFinite(n) && n > 0) fallback[lean] = Math.floor(n)
    }
    counts = fallback
  }
  const outletCount =
    outlets.length > 0
      ? outlets.length
      : Number(raw.outletCount) > 0
        ? Math.floor(Number(raw.outletCount))
        : totalOf(counts)

  return {
    id,
    title,
    latestSeen,
    outletCount,
    counts,
    outlets,
  }
}

function storySummary(story) {
  return {
    id: story.id,
    title: story.title,
    latestSeen: story.latestSeen,
    outletCount: story.outletCount,
    counts: story.counts,
  }
}

function sortNewest(a, b) {
  if (a.latestSeen !== b.latestSeen) return b.latestSeen - a.latestSeen
  return a.id.localeCompare(b.id)
}

function sortWidest(a, b) {
  const spread = spreadOf(b.counts) - spreadOf(a.counts)
  if (spread !== 0) return spread
  const total = totalOf(b.counts) - totalOf(a.counts)
  if (total !== 0) return total
  if (a.latestSeen !== b.latestSeen) return b.latestSeen - a.latestSeen
  return a.id.localeCompare(b.id)
}

function makeLeanSplit(stories, leanSets) {
  const counts = { left: 0, center: 0, right: 0 }
  for (const story of stories) {
    const leans = leanSets.get(story.id)
    if (!leans) continue
    for (const lean of HUB_LEANS) {
      if (leans.has(lean)) counts[lean] += 1
    }
  }
  const total = stories.length
  return {
    counts,
    percents: {
      left: leanPercent(counts.left, total),
      center: leanPercent(counts.center, total),
      right: leanPercent(counts.right, total),
    },
  }
}

function buildCountryFeeds(rows, storiesById) {
  return rows.map((row) => {
    const matched = row.storyIds
      .map((id) => storiesById.get(id))
      .filter(Boolean)
      .sort(sortNewest)
    const items = matched.slice(0, HUB_COUNTRY_FEED_LIMIT).map((story) => ({
      id: story.id,
      title: story.title,
      latestSeen: story.latestSeen,
      description: storyDescription(story),
    }))
    if (items.length === 0) {
      items.push({
        id: `country-${row.slug}`,
        title: `${row.name} news coverage on NeutralWire`,
        latestSeen: row.latestSeen || Date.now(),
        description: `See news coverage from outlets linked to ${row.name} on NeutralWire.`,
        link: `${HUB_SITE_URL}${row.pagePath}`,
      })
    }
    return {
      slug: row.slug,
      code: row.code,
      name: row.name,
      pagePath: row.pagePath,
      feedPath: row.feedPath,
      title: `NeutralWire — ${row.name} news coverage`,
      description: `${row.storyCount} stories from ${row.outletCount} outlets linked to ${row.name}, with left, centre and right coverage on NeutralWire.`,
      count: items.length,
      items,
    }
  })
}

/**
 * @param {any} openData
 * @param {{ id: string, topic: any }[]} rawStories
 * @param {{ key: string, a: { id: string, name: string, slug: string }, b: { id: string, name: string, slug: string }, sharedCount: number }[]} comparePairs
 * @param {{ updatedAt?: string }} [opts]
 */
export function buildHubCatalog(openData, rawStories, comparePairs = [], opts = {}) {
  const updatedAt = str(opts.updatedAt) || new Date().toISOString()
  const outlets = normalizeOutlets(openData)
  const slugs = buildOutletSlugMap(outlets)
  const outletById = new Map()
  const outletByName = new Map()
  for (const outlet of outlets) {
    outlet.slug = slugs.get(outlet.id) || outlet.id.toLowerCase()
    outletById.set(outlet.id.toLowerCase(), outlet)
    const nameKey = normalizeKey(outlet.name)
    if (nameKey && !outletByName.has(nameKey)) outletByName.set(nameKey, outlet)
  }

  const storiesById = new Map()
  for (const raw of Array.isArray(openData?.stories) ? openData.stories : []) {
    const story = normalizeStory(raw, outletById, outletByName)
    if (!story || storiesById.has(story.id)) continue
    storiesById.set(story.id, story)
  }

  // ── Country hubs ────────────────────────────────────────────────────────
  const countryMap = new Map()
  for (const outlet of outlets) {
    const code = outlet.countryCode
    if (!code) continue
    let row = countryMap.get(code)
    if (!row) {
      const slug = countrySlug(code)
      row = {
        code,
        slug,
        name: COUNTRY_NAMES[code] || code,
        pagePath: `/country/${slug}`,
        feedPath: `/feed/country/${slug}.xml`,
        outletIds: new Set(),
        outletStoryCounts: new Map(),
        storyIds: [],
        storyLeanSets: new Map(),
        latestSeen: 0,
      }
      countryMap.set(code, row)
    }
    row.outletIds.add(outlet.id.toLowerCase())
    row.outletStoryCounts.set(outlet.id.toLowerCase(), 0)
  }

  for (const story of storiesById.values()) {
    const byCountry = new Map()
    for (const matched of story.outlets) {
      const known = matched.known ? outletById.get(matched.knownId.toLowerCase()) : null
      if (!known || !known.countryCode) continue
      const row = countryMap.get(known.countryCode)
      if (!row || !row.outletIds.has(known.id.toLowerCase())) continue
      let entry = byCountry.get(known.countryCode)
      if (!entry) {
        entry = { outletIds: new Set(), leans: new Set() }
        byCountry.set(known.countryCode, entry)
      }
      entry.outletIds.add(known.id.toLowerCase())
      if (known.leaning) entry.leans.add(known.leaning)
    }
    for (const [code, entry] of byCountry) {
      const row = countryMap.get(code)
      row.storyIds.push(story.id)
      row.storyLeanSets.set(story.id, entry.leans)
      for (const outletId of entry.outletIds) {
        row.outletStoryCounts.set(outletId, (row.outletStoryCounts.get(outletId) || 0) + 1)
      }
      if (story.latestSeen > row.latestSeen) row.latestSeen = story.latestSeen
    }
  }

  const pairList = Array.isArray(comparePairs) ? comparePairs : []
  const countryRows = []
  for (const row of countryMap.values()) {
    const matchedStories = row.storyIds
      .map((id) => storiesById.get(id))
      .filter(Boolean)
    const split = makeLeanSplit(matchedStories, row.storyLeanSets)
    const countryOutlets = outlets
      .filter((outlet) => outlet.countryCode === row.code)
      .map((outlet) => ({
        id: outlet.id,
        name: outlet.name,
        slug: outlet.slug,
        leaning: outlet.leaning,
        label: outlet.label,
        homepage: outlet.homepage,
        storyCount: row.outletStoryCounts.get(outlet.id.toLowerCase()) || 0,
      }))
    const topComparePairs = pairList
      .filter(
        (pair) =>
          row.outletIds.has(str(pair?.a?.id).toLowerCase()) ||
          row.outletIds.has(str(pair?.b?.id).toLowerCase()),
      )
      .sort((x, y) => {
        if (x.sharedCount !== y.sharedCount) return y.sharedCount - x.sharedCount
        return str(x.key).localeCompare(str(y.key))
      })
      .slice(0, HUB_COMPARE_LIMIT)
      .map((pair) => ({
        key: str(pair.key),
        a: { id: str(pair.a?.id), name: str(pair.a?.name), slug: str(pair.a?.slug) },
        b: { id: str(pair.b?.id), name: str(pair.b?.name), slug: str(pair.b?.slug) },
        sharedCount: Number(pair.sharedCount) || 0,
      }))
    const widestStories = [...matchedStories].sort(sortWidest).slice(0, HUB_WIDEST_LIMIT).map(storySummary)
    const latestStories = [...matchedStories].sort(sortNewest).slice(0, HUB_STORY_LIMIT).map(storySummary)
    const outletCount = countryOutlets.length
    const storyCount = matchedStories.length
    countryRows.push({
      code: row.code,
      slug: row.slug,
      name: row.name,
      pagePath: row.pagePath,
      feedPath: row.feedPath,
      outletCount,
      storyCount,
      latestSeen: row.latestSeen || 0,
      leanSplit: split,
      outlets: countryOutlets,
      topComparePairs,
      widestStories,
      latestStories,
      storyIds: [...row.storyIds].sort((a, b) => {
        const at = storiesById.get(a)?.latestSeen ?? -Infinity
        const bt = storiesById.get(b)?.latestSeen ?? -Infinity
        if (at !== bt) return bt - at
        return a.localeCompare(b)
      }),
    })
  }
  countryRows.sort((a, b) => {
    if (a.latestSeen !== b.latestSeen) return b.latestSeen - a.latestSeen
    if (a.storyCount !== b.storyCount) return b.storyCount - a.storyCount
    return a.slug.localeCompare(b.slug)
  })
  const countries = countryRows.map(({ storyIds: _storyIds, ...rest }) => rest)
  const countryFeeds = buildCountryFeeds(countryRows, storiesById)

  // ── Topic hubs ──────────────────────────────────────────────────────────
  const topicMap = new Map()
  for (const rawStory of Array.isArray(rawStories) ? rawStories : []) {
    if (!rawStory || typeof rawStory !== 'object') continue
    const storyId = str(rawStory.id)
    if (!storyId || !storiesById.has(storyId)) continue
    const topic = rawStory.topic || rawStory
    const articles = Array.isArray(topic?.articles) ? topic.articles : []
    const byCategory = new Map()
    for (const article of articles) {
      if (!article || typeof article !== 'object') continue
      const category = str(article.category).toLowerCase()
      if (!category) continue
      const slug = topicSlug(category)
      if (!slug) continue
      let entry = byCategory.get(slug)
      if (!entry) {
        entry = { category, slug, label: topicLabel(category), outlets: new Map(), leans: new Set() }
        byCategory.set(slug, entry)
      }
      const outletId = str(article.sourceId).toLowerCase()
      const outletName = normalizeKey(article.sourceName)
      const known =
        (outletId ? outletById.get(outletId) : undefined) ||
        (outletName ? outletByName.get(outletName) : undefined)
      const leaning = known?.leaning || normalizeLeaning(article.leaning)
      if (leaning) entry.leans.add(leaning)
      if (known) entry.outlets.set(known.id.toLowerCase(), known)
    }
    for (const entry of byCategory.values()) {
      let row = topicMap.get(entry.slug)
      if (!row) {
        row = {
          slug: entry.slug,
          category: entry.category,
          label: entry.label,
          pagePath: `/topic/${entry.slug}`,
          storyIds: new Set(),
          storyLeanSets: new Map(),
          outletStoryCounts: new Map(),
        }
        topicMap.set(entry.slug, row)
      }
      row.storyIds.add(storyId)
      const leans = row.storyLeanSets.get(storyId) || new Set()
      for (const lean of entry.leans) leans.add(lean)
      row.storyLeanSets.set(storyId, leans)
      for (const outletId of entry.outlets.keys()) {
        if (!outletById.has(outletId)) continue
        row.outletStoryCounts.set(
          outletId,
          (row.outletStoryCounts.get(outletId) || 0) + 1,
        )
      }
    }
  }

  const topicRows = []
  for (const row of topicMap.values()) {
    const storyRows = [...row.storyIds]
      .map((id) => storiesById.get(id))
      .filter(Boolean)
    const split = makeLeanSplit(storyRows, row.storyLeanSets)
    const coveringOutlets = []
    for (const [outletId, storyCount] of row.outletStoryCounts) {
      const outlet = outletById.get(outletId)
      if (!outlet) continue
      coveringOutlets.push({
        id: outlet.id,
        name: outlet.name,
        slug: outlet.slug,
        leaning: outlet.leaning,
        label: outlet.label,
        homepage: outlet.homepage,
        storyCount,
      })
    }
    coveringOutlets.sort((a, b) => {
      if (a.storyCount !== b.storyCount) return b.storyCount - a.storyCount
      return a.name.localeCompare(b.name)
    })
    const latestSeen = storyRows.reduce((max, story) => Math.max(max, story.latestSeen), 0)
    const widestStories = [...storyRows].sort(sortWidest).slice(0, HUB_WIDEST_LIMIT).map(storySummary)
    const latestStories = [...storyRows].sort(sortNewest).slice(0, HUB_STORY_LIMIT).map(storySummary)
    topicRows.push({
      slug: row.slug,
      category: row.category,
      label: row.label,
      pagePath: row.pagePath,
      outletCount: coveringOutlets.length,
      storyCount: storyRows.length,
      latestSeen,
      leanSplit: split,
      outlets: coveringOutlets,
      widestStories,
      latestStories,
    })
  }
  topicRows.sort((a, b) => {
    if (a.latestSeen !== b.latestSeen) return b.latestSeen - a.latestSeen
    if (a.storyCount !== b.storyCount) return b.storyCount - a.storyCount
    return a.slug.localeCompare(b.slug)
  })

  return {
    updatedAt,
    countries,
    topics: topicRows,
    countryFeeds,
  }
}
