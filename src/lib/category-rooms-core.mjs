/**
 * category-rooms-core.mjs — build home category rooms from the same story
 * snapshot and article category mapping used by the topic hubs.
 */

export const CATEGORY_ROOM_SLUGS = [
  'top',
  'world',
  'politics',
  'business',
  'technology',
  'science',
  'health',
  'sports',
]

export const BLINDSPOT_ROOM_SLUG = 'blindspots'
export const HOME_CATEGORY_ROOM_SLUGS = [...CATEGORY_ROOM_SLUGS, BLINDSPOT_ROOM_SLUG]

const BLINDSPOT_THRESHOLD = 0.8
const BLINDSPOT_MIN_TOTAL = 2
const BLINDSPOT_MAX_PER_SECTION = 7
const BLINDSPOT_RESULT_LIMIT = 60

function str(value) {
  return typeof value === 'string' ? value.trim() : ''
}

export function categorySlug(value) {
  return str(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** Topic category slugs from its article categories, same rule as hubs-core. */
export function topicCategorySlugs(topic) {
  const slugs = new Set()
  for (const article of Array.isArray(topic?.articles) ? topic.articles : []) {
    if (!article || typeof article !== 'object') continue
    const slug = categorySlug(article.category)
    if (slug) slugs.add(slug)
  }
  return slugs
}

/** Normalize a stories object/map or array into a plain topic list. */
export function collectSnapshotTopics(stories) {
  const raw = Array.isArray(stories)
    ? stories
    : stories && typeof stories === 'object'
      ? Object.values(stories)
      : []
  const topics = []
  const seen = new Set()
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const topic = entry.topic && typeof entry.topic === 'object' ? entry.topic : entry
    const id = str(topic?.topicId) || str(entry?.id)
    if (!id || seen.has(id) || !str(topic?.title)) continue
    seen.add(id)
    topics.push({ ...topic, topicId: id })
  }
  return topics
}

/** Count snapshot stories belonging to each category from their articles. */
export function snapshotCategoryCounts(stories) {
  const counts = {}
  for (const slug of CATEGORY_ROOM_SLUGS) counts[slug] = 0
  for (const topic of collectSnapshotTopics(stories)) {
    const slugs = topicCategorySlugs(topic)
    for (const slug of CATEGORY_ROOM_SLUGS) {
      if (slugs.has(slug)) counts[slug] += 1
    }
  }
  return counts
}

/** Build one category room from snapshot topics that have that article category. */
export function buildCategoryRoomFromSnapshot(stories, category, now = Date.now()) {
  const slug = categorySlug(category)
  const topics = collectSnapshotTopics(stories)
    .filter((topic) => topicCategorySlugs(topic).has(slug))
    .sort((a, b) => {
      const latest = (Number(b.latestSeen) || 0) - (Number(a.latestSeen) || 0)
      if (latest !== 0) return latest
      const coverage = (Number(b.coverage) || 0) - (Number(a.coverage) || 0)
      if (coverage !== 0) return coverage
      return str(a.topicId).localeCompare(str(b.topicId))
    })

  const sourceIds = new Set()
  let articleCount = 0
  let latestSeen = 0
  for (const topic of topics) {
    latestSeen = Math.max(latestSeen, Number(topic.latestSeen) || 0)
    for (const article of Array.isArray(topic.articles) ? topic.articles : []) {
      if (!article || typeof article !== 'object') continue
      const key = str(article.sourceId) || str(article.sourceName)
      if (key) sourceIds.add(key.toLowerCase())
      articleCount++
    }
  }
  const updatedAt = latestSeen || now

  return {
    category: slug,
    country: '',
    countryName: '',
    topics,
    cached: true,
    fresh: true,
    refreshing: false,
    sourceCount: sourceIds.size,
    articleCount,
    fetchedAt: new Date(updatedAt).toISOString(),
    updatedAt,
  }
}

function topicLeanCounts(topic) {
  let left = Number(topic?.leanLeft) || 0
  let center = Number(topic?.leanCenter) || 0
  let right = Number(topic?.leanRight) || 0
  if (left + center + right > 0) return { left, center, right }
  for (const article of Array.isArray(topic?.articles) ? topic.articles : []) {
    if (!article || typeof article !== 'object') continue
    if (article.leaning === 'left') left++
    else if (article.leaning === 'center') center++
    else if (article.leaning === 'right') right++
  }
  return { left, center, right }
}

function normalizeTitleKey(title) {
  return str(title).toLowerCase().replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim()
}

/**
 * Derived blindspots room: same rules as /api/news?category=blindspots.
 * Reads current category room topics, keeps stories with >=80% coverage from
 * one side and at least 2 outlets, and groups them by their source category.
 */
export function buildBlindspotsRoom(rooms, now = Date.now()) {
  const allTopics = []
  const seenIds = new Set()
  const seenTitles = new Set()
  const topicToCategory = new Map()

  for (const cat of CATEGORY_ROOM_SLUGS) {
    for (const topic of Array.isArray(rooms?.[cat]?.topics) ? rooms[cat].topics : []) {
      if (!topic || typeof topic !== 'object') continue
      const id = str(topic.topicId) || str(topic.id)
      if (!id || seenIds.has(id)) continue
      const titleKey = normalizeTitleKey(topic.title)
      if (titleKey && seenTitles.has(titleKey)) continue
      seenIds.add(id)
      if (titleKey) seenTitles.add(titleKey)
      allTopics.push(topic)
      topicToCategory.set(id, cat)
    }
  }

  const candidates = allTopics
    .map((topic) => {
      const { left, center, right } = topicLeanCounts(topic)
      const total = left + center + right
      const leftPct = total > 0 ? left / total : 0
      const rightPct = total > 0 ? right / total : 0
      let side = null
      let pct = 0
      if (leftPct >= BLINDSPOT_THRESHOLD) {
        side = 'left'
        pct = Math.round(rightPct * 100)
      } else if (rightPct >= BLINDSPOT_THRESHOLD) {
        side = 'right'
        pct = Math.round(leftPct * 100)
      }
      return { topic, side, pct, total }
    })
    .filter((entry) => entry.side !== null && entry.total >= BLINDSPOT_MIN_TOTAL)
    .sort((a, b) => {
      if (a.pct !== b.pct) return a.pct - b.pct
      return (Number(b.topic.coverage) || 0) - (Number(a.topic.coverage) || 0)
    })

  const sections = {}
  for (const entry of candidates) {
    const topic = entry.topic
    const id = str(topic.topicId) || str(topic.id)
    const cat = topicToCategory.get(id) || 'top'
    if (!sections[cat]) sections[cat] = []
    if (sections[cat].length >= BLINDSPOT_MAX_PER_SECTION) continue
    sections[cat].push({
      ...topic,
      blindspotSide: entry.side ?? undefined,
      blindspotPct: entry.pct,
    })
  }

  const topics = candidates.slice(0, BLINDSPOT_RESULT_LIMIT).map((entry) => ({
    ...entry.topic,
    blindspotSide: entry.side ?? undefined,
    blindspotPct: entry.pct,
  }))

  const sourceIds = new Set()
  for (const topic of allTopics) {
    for (const article of Array.isArray(topic.articles) ? topic.articles : []) {
      const key = str(article?.sourceId) || str(article?.sourceName)
      if (key) sourceIds.add(key.toLowerCase())
    }
  }

  return {
    category: BLINDSPOT_ROOM_SLUG,
    country: '',
    countryName: '',
    topics,
    sections,
    cached: true,
    fresh: true,
    refreshing: false,
    sourceCount: sourceIds.size,
    articleCount: allTopics.length,
    fetchedAt: new Date(now).toISOString(),
    updatedAt: now,
  }
}

function roomIsUsable(room, category) {
  if (!room || !Array.isArray(room.topics) || room.topics.length === 0) return false
  const label = categorySlug(room.category)
  if (label && label !== categorySlug(category)) return false
  return true
}

/**
 * Fill empty or wrongly labelled tab rooms from snapshot stories and rebuild
 * the derived blindspots room. Existing non-empty, correctly labelled rooms
 * stay untouched.
 */
export function ensureCategoryRoomsFromSnapshot(rooms, stories, now = Date.now()) {
  const out = { ...(rooms || {}) }
  const repaired = []

  for (const category of CATEGORY_ROOM_SLUGS) {
    if (roomIsUsable(out[category], category)) continue
    const rebuilt = buildCategoryRoomFromSnapshot(stories, category, now)
    if (rebuilt.topics.length > 0 || !out[category] || !Array.isArray(out[category].topics)) {
      out[category] = rebuilt
      if (rebuilt.topics.length > 0) repaired.push(category)
    }
  }

  out[BLINDSPOT_ROOM_SLUG] = buildBlindspotsRoom(out, now)
  return { rooms: out, repaired }
}
