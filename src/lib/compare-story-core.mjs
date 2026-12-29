/**
 * compare-story-core.mjs — build-time helper that maps each built story page
 * to the outlet comparison pages for pairs inside its story group.
 *
 * Runs in the prebuild step (node scripts/build-open-data.mjs), so story pages
 * only need to read one small JSON file instead of the full open-data document.
 * Keep the pair rules in sync with src/lib/compare-pages.ts.
 */

export const COMPARE_PAIR_THRESHOLD = 10
export const COMPARE_PAIR_CAP = 200
export const STORY_COMPARE_PAIR_LIMIT = 3
// Keep in sync with COMPARE_SNAPSHOT_STORY_LIMIT in src/lib/compare-pages.ts.
export const COMPARE_SNAPSHOT_STORY_LIMIT = 1000

const VALID_RATINGS = new Set(['left', 'center', 'right'])

function str(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeKey(value) {
  return str(value).toLowerCase().replace(/\s+/g, ' ').trim()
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

/**
 * Build a compact map: story id -> up to 3 compare pairs whose two outlets
 * both covered that story. Only chosen pairs (threshold, cap) are included.
 *
 * Pair counts come from `compareIds` (the newest 1,000 stories by default),
 * matching the compare pages. The map is emitted for every id in `storyIds`,
 * so older story pages can still show valid compare links.
 */
export function buildStoryCompares(openData, storyIds, compareIds = storyIds) {
  const rawOutlets = Array.isArray(openData?.outlets) ? openData.outlets : []
  const seenIds = new Set()
  const normalized = []
  for (const source of rawOutlets) {
    if (!source || typeof source !== 'object') continue
    const id = str(source.id)
    const name = str(source.name)
    if (!id || !name) continue
    const key = id.toLowerCase()
    if (seenIds.has(key)) continue
    const rating = str(source.rating ?? source.leaning).toLowerCase()
    if (!VALID_RATINGS.has(rating)) continue
    seenIds.add(key)
    normalized.push({ id, name, rating })
  }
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

  const allowedIds = new Set(
    (Array.isArray(storyIds) ? storyIds : []).filter((id) => typeof id === 'string' && id),
  )
  const countIds = new Set(
    (Array.isArray(compareIds) ? compareIds : []).filter((id) => typeof id === 'string' && id),
  )
  const storyById = new Map()
  for (const story of Array.isArray(openData?.stories) ? openData.stories : []) {
    if (!story || typeof story !== 'object') continue
    const id = str(story.id)
    if (id && allowedIds.has(id)) storyById.set(id, story)
  }

  const matchedOutlets = (story) => {
    const matched = new Map()
    for (const raw of Array.isArray(story.outlets) ? story.outlets : []) {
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
  for (const storyId of countIds) {
    const story = storyById.get(storyId)
    if (!story) continue
    const covered = matchedOutlets(story)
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
          pair = { key, a, b, sharedCount: 0 }
          pairMap.set(key, pair)
        }
        pair.sharedCount += 1
      }
    }
  }

  const chosen = [...pairMap.values()]
    .filter((pair) => pair.sharedCount >= COMPARE_PAIR_THRESHOLD)
    .sort((x, y) => {
      if (x.sharedCount !== y.sharedCount) return y.sharedCount - x.sharedCount
      if (x.a.name !== y.a.name) return x.a.name.localeCompare(y.a.name)
      if (x.b.name !== y.b.name) return x.b.name.localeCompare(y.b.name)
      return x.key.localeCompare(y.key)
    })
    .slice(0, COMPARE_PAIR_CAP)

  const stories = {}
  for (const storyId of allowedIds) {
    const story = storyById.get(storyId)
    if (!story) continue
    const covered = matchedOutlets(story)
    if (covered.length < 2) continue
    const coveredIds = new Set(covered.map((outlet) => outlet.id))
    const list = []
    for (const pair of chosen) {
      if (list.length >= STORY_COMPARE_PAIR_LIMIT) break
      if (!coveredIds.has(pair.a.id) || !coveredIds.has(pair.b.id)) continue
      list.push({
        key: pair.key,
        a: { name: pair.a.name },
        b: { name: pair.b.name },
        sharedCount: pair.sharedCount,
      })
    }
    if (list.length > 0) stories[storyId] = list
  }

  return { stories }
}
