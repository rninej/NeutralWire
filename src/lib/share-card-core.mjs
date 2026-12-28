/**
 * share-card-core.mjs — pure helpers for the static story share images.
 *
 * Plain JavaScript on purpose: the build script
 * (scripts/generate-share-cards.mjs) runs with Node and imports this file
 * directly, and the TypeScript wrapper src/lib/share-card.ts re-exports it
 * for the app and tests. Keep this file free of Next/Firebase imports.
 */

/** Shorten a headline at a word boundary for the share card. */
export function cardHeadline(title, max = 110) {
  const clean = (title || '').replace(/\s+/g, ' ').trim()
  if (!clean) return 'How left, centre and right cover the same story'
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max - 1)
  const lastSpace = cut.lastIndexOf(' ')
  const base = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut
  return `${base.replace(/[,.;:\s]+$/, '')}…`
}

/** The static URL path of the story share image (generated at build time). */
export function storyCardPath(id) {
  return `/share/story/${encodeURIComponent(id)}.png`
}

/** Up to `max` unique outlet names, in the order they appear. */
export function outletNames(articles, max = 4) {
  const names = []
  const seen = new Set()
  for (const a of articles || []) {
    const name = (a?.sourceName || '').trim()
    if (!name) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    names.push(name)
    if (names.length >= max) break
  }
  return names
}

/** Human line for the card footer, e.g. "BBC · Reuters · AP + 5 more". */
export function sourcesLine(articles, max = 3) {
  const total = new Set(
    (articles || [])
      .map((a) => (a?.sourceName || '').trim().toLowerCase())
      .filter(Boolean),
  ).size
  const names = outletNames(articles, max)
  if (names.length === 0) return 'Multiple outlets, one story'
  const extra = total - names.length
  return extra > 0 ? `${names.join(' · ')} + ${extra} more` : names.join(' · ')
}

/**
 * Split the outlets covering a story into left / centre / right lists.
 * Each side has the unique outlet count and up to `maxPerSide` names.
 * Articles without a known lean are ignored.
 */
export function partitionOutlets(articles, maxPerSide = 4) {
  const sides = {
    left: { names: [], count: 0 },
    center: { names: [], count: 0 },
    right: { names: [], count: 0 },
  }
  const seen = { left: new Set(), center: new Set(), right: new Set() }
  for (const a of articles || []) {
    const lean = a?.leaning
    if (!lean || !Object.prototype.hasOwnProperty.call(sides, lean)) continue
    const name = (a?.sourceName || '').trim()
    if (!name) continue
    const key = name.toLowerCase()
    if (seen[lean].has(key)) continue
    seen[lean].add(key)
    sides[lean].count += 1
    if (sides[lean].names.length < maxPerSide) sides[lean].names.push(name)
  }
  return sides
}

/**
 * Everything the share card needs for one story: the shortened headline,
 * the three outlet columns and the total outlet count.
 */
export function cardContent(story, opts = {}) {
  const topic = story?.topic || story || {}
  const sides = partitionOutlets(topic.articles, opts.maxPerSide ?? 4)
  const total = sides.left.count + sides.center.count + sides.right.count
  return {
    headline: cardHeadline(topic.title, opts.maxHeadline ?? 105),
    sides,
    total,
  }
}
