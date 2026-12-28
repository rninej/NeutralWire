/**
 * landing-examples.ts — pure helpers for the search landing pages.
 * Picks example stories from the build-time snapshot so the pages can be
 * fully static. Kept free of Next/Firebase imports so bun test can run it.
 */

import { partitionOutlets } from './share-card'

export interface LandingTopic {
  topicId?: string
  title?: string
  articles?: Array<{ sourceName?: string; leaning?: string }>
  coverage?: number
}

export interface ExampleStory {
  id: string
  title: string
  left: number
  center: number
  right: number
  total: number
  outlets: {
    left: string[]
    center: string[]
    right: string[]
  }
}

/**
 * Pick up to `limit` example stories, best first:
 * stories with outlets on all three sides come first, then the widest
 * coverage, then the most balanced spread. Deterministic for a given input.
 */
export function pickExampleStories(
  topics: readonly LandingTopic[] | null | undefined,
  limit = 3,
  maxPerSide = 3,
): ExampleStory[] {
  const seen = new Set<string>()
  const out: ExampleStory[] = []
  for (const t of topics || []) {
    const id = (t?.topicId || '').trim()
    const title = (t?.title || '').replace(/\s+/g, ' ').trim()
    if (!id || !title || seen.has(id)) continue
    seen.add(id)
    const sides = partitionOutlets(
      (t.articles || []) as Array<{ sourceName?: string; leaning?: string }>,
      maxPerSide,
    )
    const left = sides.left.count
    const center = sides.center.count
    const right = sides.right.count
    out.push({
      id,
      title,
      left,
      center,
      right,
      total: left + center + right,
      outlets: {
        left: sides.left.names,
        center: sides.center.names,
        right: sides.right.names,
      },
    })
  }
  const allSides = (s: ExampleStory) => (s.left > 0 ? 1 : 0) + (s.center > 0 ? 1 : 0) + (s.right > 0 ? 1 : 0)
  const balance = (s: ExampleStory) => Math.min(s.left, s.center, s.right)
  return out
    .sort(
      (a, b) =>
        allSides(b) - allSides(a) ||
        b.total - a.total ||
        balance(b) - balance(a) ||
        a.id.localeCompare(b.id),
    )
    .slice(0, Math.max(0, limit))
}
