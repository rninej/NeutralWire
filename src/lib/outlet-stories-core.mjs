/**
 * outlet-stories-core.mjs — pure builder for the per-outlet story index.
 *
 * Used by two static features:
 *  - the grouped, paginated story list below /outlet/<slug> content
 *  - the small "More from <outlet>" block on each story page
 *
 * Stories are kept newest first and only ids passed in `allowedIds` are
 * included, so links never point at a page missing from the build.
 */

function str(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeName(name) {
  return name.toLowerCase().replace(/\s+/g, ' ').trim()
}

/**
 * @param {{ outlets?: unknown[], stories?: unknown[] }} openData
 * @param {Set<string>|string[]|null} [allowedIds]
 */
export function buildOutletStoriesIndex(openData, allowedIds = null) {
  const allowed =
    allowedIds instanceof Set
      ? allowedIds
      : Array.isArray(allowedIds)
        ? new Set(allowedIds)
        : null
  const outlets = {}
  const byName = {}

  const register = (raw) => {
    if (!raw || typeof raw !== 'object') return null
    const name = str(raw.name) || str(raw.sourceName)
    const rawId = str(raw.id) || str(raw.sourceId)
    const key = (rawId || name).toLowerCase()
    if (!key) return null
    if (!outlets[key]) {
      outlets[key] = { id: rawId || key, name: name || rawId || key, stories: [] }
    } else if (name && !outlets[key].name) {
      outlets[key].name = name
    }
    const nameKey = normalizeName(name)
    if (nameKey && !byName[nameKey]) byName[nameKey] = key
    return key
  }

  for (const outlet of Array.isArray(openData?.outlets) ? openData.outlets : []) {
    register(outlet)
  }

  const stories = Array.isArray(openData?.stories) ? openData.stories : []
  const rows = []
  const seenStories = new Set()
  for (const raw of stories) {
    if (!raw || typeof raw !== 'object') continue
    const id = str(raw.id)
    const title = str(raw.title)
    if (!id || !title || seenStories.has(id)) continue
    if (allowed && !allowed.has(id)) continue
    seenStories.add(id)
    const latestSeen = Number(raw.latestSeen)
    rows.push({
      id,
      title,
      latestSeen: Number.isFinite(latestSeen) && latestSeen > 0 ? latestSeen : null,
      outlets: Array.isArray(raw.outlets) ? raw.outlets : [],
    })
  }

  rows.sort((a, b) => {
    const at = a.latestSeen ?? -Infinity
    const bt = b.latestSeen ?? -Infinity
    if (at !== bt) return bt - at
    return a.id.localeCompare(b.id)
  })

  for (const story of rows) {
    const seenKeys = new Set()
    for (const rawOutlet of story.outlets) {
      const key = register(rawOutlet)
      if (!key || seenKeys.has(key)) continue
      seenKeys.add(key)
      outlets[key].stories.push({
        id: story.id,
        title: story.title,
        latestSeen: story.latestSeen,
      })
    }
  }

  return { outlets, byName }
}
