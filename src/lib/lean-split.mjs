/**
 * lean-split.mjs — one shared lean-split definition and rounding rule.
 *
 * A story-lean mention is one (story, lean) pair for each lean present among
 * the story's outlets. A story with outlets on the left and in the centre
 * adds one left mention and one centre mention. Stories with no lean label
 * add no mentions and are left out.
 *
 * Shares are each mention count divided by the total number of mentions,
 * rounded to whole numbers with the largest-remainder method so the three
 * rounded shares always add to exactly 100 when the total is above zero.
 */

export const LEAN_SPLIT_LEANS = ['left', 'center', 'right']

function cleanCount(value) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

/** Normalise any left/center/right count object to whole non-negative counts. */
export function normalizeLeanCounts(counts) {
  return {
    left: cleanCount(counts?.left),
    center: cleanCount(counts?.center),
    right: cleanCount(counts?.right),
  }
}

export function leanMentionTotal(counts) {
  const clean = normalizeLeanCounts(counts)
  return clean.left + clean.center + clean.right
}

/**
 * Round left/center/right shares to whole numbers that add to 100.
 * Floors every exact share, then gives the remaining points to the largest
 * fractional remainders (ties: larger count, then left/center/right order).
 * A zero total returns 0/0/0 because there is no share to round.
 */
export function splitPercentages(counts) {
  const clean = normalizeLeanCounts(counts)
  const total = clean.left + clean.center + clean.right
  const percents = { left: 0, center: 0, right: 0 }
  if (total === 0) return percents

  const parts = LEAN_SPLIT_LEANS.map((lean, order) => {
    const exact = (clean[lean] / total) * 100
    const floor = Math.floor(exact)
    return { lean, order, floor, count: clean[lean], remainder: exact - floor }
  })
  let used = parts.reduce((sum, part) => sum + part.floor, 0)
  const ranked = [...parts].sort(
    (a, b) =>
      b.remainder - a.remainder ||
      b.count - a.count ||
      a.order - b.order,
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

/** Build a split object with counts, total mentions and rounded percents. */
export function buildLeanSplit(counts) {
  const clean = normalizeLeanCounts(counts)
  return {
    counts: clean,
    total: clean.left + clean.center + clean.right,
    percents: splitPercentages(clean),
  }
}

/**
 * Count story-lean mentions from an iterable of lean sets/arrays (one per
 * story). A story with no valid lean adds nothing and is left out.
 */
export function countStoryLeanMentions(storyLeans) {
  const counts = { left: 0, center: 0, right: 0 }
  for (const leans of storyLeans ?? []) {
    const seen = new Set()
    for (const value of leans ?? []) {
      const lean = String(value || '').toLowerCase()
      if (lean === 'left' || lean === 'center' || lean === 'right') seen.add(lean)
    }
    for (const lean of seen) counts[lean] += 1
  }
  return counts
}
