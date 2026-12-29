import fs from 'node:fs'
import path from 'node:path'
import {
  HOME_CATEGORY_ROOM_SLUGS,
  CATEGORY_ROOM_SLUGS,
  BLINDSPOT_ROOM_SLUG,
  buildBlindspotsRoom,
  snapshotCategoryCounts,
} from '../src/lib/category-rooms-core.mjs'

/** Category rooms the home page can fetch from /data/news/<category>.json. */
export const HOME_CATEGORY_ROOMS = [
  'top', 'world', 'politics', 'business', 'technology', 'science', 'health', 'sports', 'blindspots',
]

/** Country rooms the home page can fetch for relevant/mycountry. */
export const HOME_COUNTRY_CODES = [
  'GB', 'US', 'IN', 'AU', 'CA', 'DE', 'FR', 'ES', 'IT', 'NL', 'IE', 'NZ', 'SG', 'AE', 'SA',
  'TR', 'PL', 'UA', 'BR', 'MX', 'AR', 'CO', 'CL', 'NG', 'ZA', 'KE', 'GH', 'EG', 'PK', 'BD', 'PH', 'ID', 'JP', 'KR', 'CN', 'RU',
]

export const HOME_REQUIRED_JSON_PATHS = [
  '/top-stories.json',
  ...HOME_CATEGORY_ROOMS.map((cat) => `/data/news/${cat}.json`),
  ...HOME_COUNTRY_CODES.flatMap((cc) => [
    `/data/news/relevant__${cc}.json`,
    `/data/news/mycountry__${cc}.json`,
  ]),
]

export function emptyNewsRoom(category, country, now = Date.now()) {
  return {
    category,
    country: country || '',
    countryName: country || '',
    topics: [],
    cached: true,
    fresh: true,
    refreshing: false,
    sourceCount: 0,
    articleCount: 0,
    fetchedAt: new Date(now).toISOString(),
    updatedAt: now,
  }
}

/**
 * Guarantee that every room the home page can request exists, even when the
 * upstream cache is missing a room (for example technology and sports).
 * Missing relevant__CC rooms fall back to the global GB relevant room so the
 * main feed still shows stories; missing mycountry__CC rooms stay empty.
 */
export function ensureHomeRooms(rooms, now = Date.now()) {
  const out = { ...(rooms || {}) }

  for (const cat of HOME_CATEGORY_ROOMS) {
    const room = out[cat]
    if (!room || !Array.isArray(room.topics)) out[cat] = emptyNewsRoom(cat, '', now)
  }

  const gbRelevant = out['relevant__GB']
  const relevantFallback =
    gbRelevant && Array.isArray(gbRelevant.topics) && gbRelevant.topics.length > 0
      ? gbRelevant
      : out.top && Array.isArray(out.top.topics) && out.top.topics.length > 0
        ? out.top
        : null

  for (const cc of HOME_COUNTRY_CODES) {
    for (const cat of ['relevant', 'mycountry']) {
      const key = `${cat}__${cc}`
      if (out[key] && Array.isArray(out[key].topics)) continue
      if (cat === 'relevant' && relevantFallback) {
        out[key] = {
          ...emptyNewsRoom('relevant', cc, now),
          countryName: relevantFallback.countryName || cc,
          topics: relevantFallback.topics,
          sourceCount: relevantFallback.sourceCount ?? relevantFallback.topics.length,
          articleCount: relevantFallback.topics.length,
          fetchedAt: relevantFallback.fetchedAt || new Date(now).toISOString(),
          updatedAt: relevantFallback.updatedAt || now,
        }
      } else {
        out[key] = emptyNewsRoom(cat, cc, now)
      }
    }
  }

  return out
}

const STORY_ID_RE = /^[A-Za-z0-9_-]+$/

function readJsonFile(file) {
  try {
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return null
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

function addStoryId(ids, value) {
  if (typeof value !== 'string') return
  const id = value.trim()
  if (id && STORY_ID_RE.test(id)) ids.add(id)
}

/**
 * Collect every story id in the current snapshot: manifest archive ids,
 * topic ids in every room JSON and ids in top-news.json.
 */
export function collectSnapshotStoryIds(dataDir) {
  const ids = new Set()
  const manifest = readJsonFile(path.join(dataDir, 'manifest.json'))
  if (manifest && Array.isArray(manifest.storyIds)) {
    for (const id of manifest.storyIds) addStoryId(ids, id)
  }

  const newsDir = path.join(dataDir, 'news')
  if (fs.existsSync(newsDir) && fs.statSync(newsDir).isDirectory()) {
    for (const name of fs.readdirSync(newsDir)) {
      if (!name.endsWith('.json')) continue
      const room = readJsonFile(path.join(newsDir, name))
      if (!room || !Array.isArray(room.topics)) continue
      for (const topic of room.topics) {
        if (topic && typeof topic === 'object') addStoryId(ids, topic.topicId)
      }
    }
  }

  const topNews = readJsonFile(path.join(dataDir, 'top-news.json'))
  if (topNews && Array.isArray(topNews.topics)) {
    for (const topic of topNews.topics) {
      if (topic && typeof topic === 'object') addStoryId(ids, topic.topicId)
    }
  }

  return [...ids].sort()
}

/**
 * Fail the build when any story in the current snapshot has no
 * /data/stories/<id>.json file (or the file is invalid JSON).
 */
export function verifyStoryExportAssets(outDir) {
  const directData = path.join(outDir, 'data')
  const dataDir =
    fs.existsSync(directData) && fs.statSync(directData).isDirectory() ? directData : outDir
  const ids = collectSnapshotStoryIds(dataDir)
  const missing = []
  const invalid = []

  for (const id of ids) {
    const url = `/data/stories/${id}.json`
    const file = path.join(dataDir, 'stories', `${id}.json`)
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
      missing.push(url)
      continue
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (!parsed || typeof parsed !== 'object') invalid.push(url)
    } catch {
      invalid.push(url)
    }
  }

  if (missing.length > 0 || invalid.length > 0) {
    const details = []
    if (missing.length > 0) {
      const shown = missing.slice(0, 8).join(', ')
      const more = missing.length > 8 ? ` (+${missing.length - 8} more)` : ''
      details.push(`missing ${missing.length} story file(s): ${shown}${more}`)
    }
    if (invalid.length > 0) {
      const shown = invalid.slice(0, 8).join(', ')
      const more = invalid.length > 8 ? ` (+${invalid.length - 8} more)` : ''
      details.push(`invalid story JSON: ${shown}${more}`)
    }
    throw new Error(`Story snapshot files are missing from the static export (${details.join('; ')})`)
  }

  return { checked: ids.length }
}

/** Fail the build when any JSON file the home page fetches is missing or invalid. */
export function verifyHomeExportAssets(outDir) {
  const missing = []
  const invalid = []
  for (const url of HOME_REQUIRED_JSON_PATHS) {
    const file = path.join(outDir, url.replace(/^\/+/, ''))
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
      missing.push(url)
      continue
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (!parsed || typeof parsed !== 'object') invalid.push(url)
    } catch {
      invalid.push(url)
    }
  }
  if (missing.length > 0 || invalid.length > 0) {
    const details = []
    if (missing.length > 0) details.push(`missing: ${missing.join(', ')}`)
    if (invalid.length > 0) details.push(`invalid JSON: ${invalid.join(', ')}`)
    throw new Error(`Home page JSON assets are not in the static export (${details.join('; ')})`)
  }
  const storyAssets = verifyStoryExportAssets(outDir)
  return { checked: HOME_REQUIRED_JSON_PATHS.length, storiesChecked: storyAssets.checked }
}

/**
 * Fail the build when a home tab room is empty even though the snapshot has
 * stories for that category, or when a mismatch/derived room is wrong.
 */
export function verifyHomeCategoryRooms(outDir) {
  const directData = path.join(outDir, 'data')
  const dataDir =
    fs.existsSync(directData) && fs.statSync(directData).isDirectory() ? directData : outDir
  const newsDir = path.join(dataDir, 'news')
  const rooms = {}
  for (const key of HOME_CATEGORY_ROOM_SLUGS) {
    const file = path.join(newsDir, `${key}.json`)
    if (!fs.existsSync(file)) continue
    try {
      rooms[key] = JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch {
      // verifyHomeExportAssets reports malformed JSON.
    }
  }

  const storiesDir = path.join(dataDir, 'stories')
  const rawStories = []
  if (fs.existsSync(storiesDir)) {
    for (const name of fs.readdirSync(storiesDir)) {
      if (!name.endsWith('.json')) continue
      try {
        const raw = JSON.parse(fs.readFileSync(path.join(storiesDir, name), 'utf8'))
        if (raw && typeof raw === 'object') rawStories.push(raw)
      } catch {
        // verifyStoryExportAssets reports malformed story JSON.
      }
    }
  }
  const counts = snapshotCategoryCounts(rawStories)
  const roomCounts = {}
  for (const cat of HOME_CATEGORY_ROOM_SLUGS) {
    const room = rooms[cat]
    const topicCount = Array.isArray(room?.topics) ? room.topics.length : 0
    roomCounts[cat] = topicCount
    if (cat === BLINDSPOT_ROOM_SLUG) continue
    if (counts[cat] > 0 && topicCount === 0) {
      throw new Error(
        `Home category "${cat}" has 0 stories but the snapshot has ${counts[cat]} stories in that category`,
      )
    }
    const label = typeof room?.category === 'string' ? room.category.trim().toLowerCase() : ''
    if (label && label !== cat) {
      throw new Error(
        `Home category "${cat}" has room label "${room.category}" (wrong category data)`,
      )
    }
  }

  const expectedBlindspots = buildBlindspotsRoom(rooms)
  if (expectedBlindspots.topics.length > 0 && roomCounts[BLINDSPOT_ROOM_SLUG] === 0) {
    throw new Error(
      `Home category "blindspots" has 0 stories but the category rooms have ${expectedBlindspots.topics.length} blindspot stories`,
    )
  }
  if (roomCounts[BLINDSPOT_ROOM_SLUG] > 0 && expectedBlindspots.topics.length === 0) {
    throw new Error('Home category "blindspots" is missing derived blindspot sections')
  }

  return {
    checked: HOME_CATEGORY_ROOM_SLUGS.length,
    counts: roomCounts,
    snapshotCounts: Object.fromEntries(
      CATEGORY_ROOM_SLUGS.map((cat) => [cat, counts[cat] || 0]),
    ),
    blindspots: expectedBlindspots.topics.length,
  }
}
