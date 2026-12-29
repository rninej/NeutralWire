/**
 * story-related.mjs — pure related-story selector for static story pages.
 *
 * Build-time only. Takes the stories that will actually be exported as static
 * pages and picks up to 3 related stories per page: stories that share a
 * named entity in the title or at least one outlet. Related stories are
 * ordered newest first. If fewer than 3 qualify, fill with the newest other
 * stories so every page has 3 links and none point to a missing page.
 */
import { analyzeHeadline } from './story-fit.mjs'

function cleanId(value) {
  if (typeof value !== 'string') return ''
  const id = value.trim()
  return /^[A-Za-z0-9_-]+$/.test(id) ? id : ''
}

function sourceKeys(articles) {
  const keys = new Set()
  if (!Array.isArray(articles)) return keys
  for (const a of articles) {
    if (!a || typeof a !== 'object') continue
    const key = String(a.sourceId || a.sourceName || '').toLowerCase().trim()
    if (key) keys.add(key)
  }
  return keys
}

function recency(value) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : 0
}

function compareRecency(a, b) {
  if (a.latestSeen !== b.latestSeen) return b.latestSeen - a.latestSeen
  return a.id.localeCompare(b.id)
}

/**
 * Map of story id -> up to `limit` related story cards.
 * `stories` must contain only ids that exist as exported story pages.
 */
export function buildRelatedStories(stories, limit = 3) {
  const max = Math.max(0, Math.trunc(limit))
  const list = Array.isArray(stories) ? stories : []
  const prepared = []
  const seenIds = new Set()
  for (const s of list) {
    if (!s || typeof s !== 'object') continue
    const id = cleanId(s.id)
    if (!id || seenIds.has(id)) continue
    seenIds.add(id)
    const title = String(s.title || '').trim()
    const entities = title ? analyzeHeadline(title).entities : new Set()
    prepared.push({
      id,
      title,
      latestSeen: recency(s.latestSeen),
      entities,
      sources: sourceKeys(s.articles),
    })
  }

  const byEntity = new Map()
  const bySource = new Map()
  for (let i = 0; i < prepared.length; i++) {
    for (const entity of prepared[i].entities) {
      if (!byEntity.has(entity)) byEntity.set(entity, [])
      byEntity.get(entity).push(i)
    }
    for (const source of prepared[i].sources) {
      if (!bySource.has(source)) bySource.set(source, [])
      bySource.get(source).push(i)
    }
  }

  const recencyOrder = prepared.map((_, i) => i).sort((a, b) =>
    compareRecency(prepared[a], prepared[b]),
  )

  const result = {}
  for (let i = 0; i < prepared.length; i++) {
    if (max === 0) {
      result[prepared[i].id] = []
      continue
    }
    const relatedIdx = new Set()
    for (const entity of prepared[i].entities) {
      for (const j of byEntity.get(entity) || []) if (j !== i) relatedIdx.add(j)
    }
    for (const source of prepared[i].sources) {
      for (const j of bySource.get(source) || []) if (j !== i) relatedIdx.add(j)
    }

    const picked = [...relatedIdx]
      .map((j) => prepared[j])
      .sort(compareRecency)
      .slice(0, max)

    if (picked.length < max) {
      const pickedIds = new Set(picked.map((p) => p.id))
      for (const j of recencyOrder) {
        if (j === i) continue
        const candidate = prepared[j]
        if (pickedIds.has(candidate.id)) continue
        picked.push(candidate)
        pickedIds.add(candidate.id)
        if (picked.length >= max) break
      }
    }

    result[prepared[i].id] = picked.map((p) => ({
      id: p.id,
      title: p.title,
      latestSeen: p.latestSeen,
    }))
  }
  return result
}
