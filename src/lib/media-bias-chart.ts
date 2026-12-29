/**
 * media-bias-chart.ts — pure builder for /media-bias-chart.
 *
 * Uses the same outlet list and 1,000-story snapshot as /outlet/<slug> pages
 * so every story count on the chart matches the outlet page it links to.
 */
import {
  buildOutletDirectory,
  type DirectoryOutletInput,
  type DirectoryOutlet,
  type DirectoryStoryInput,
  type OutletDirectory,
} from './outlets-directory'
import { splitPercentages } from './lean-split.mjs'

export interface MediaBiasChartLeanSplit {
  counts: Record<'left' | 'center' | 'right', number>
  total: number
  percents: Record<'left' | 'center' | 'right', number>
  storyCount: number
}

export interface MediaBiasChart {
  directory: OutletDirectory
  snapshotDate: string
  leanSplit: MediaBiasChartLeanSplit
}

export function formatSnapshotDate(value: unknown): string {
  let date: Date | null = null
  if (typeof value === 'string' && value.trim()) date = new Date(value)
  else if (typeof value === 'number' && Number.isFinite(value) && value > 0) date = new Date(value)
  if (!date || Number.isNaN(date.getTime())) return 'date not in this snapshot'
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

/** Keep only stories that belong to the built static story pages. */
export function filterStoriesToIds(
  stories: unknown,
  ids: Iterable<string>,
): DirectoryStoryInput[] | undefined {
  if (!Array.isArray(stories)) return undefined
  const allowed = ids instanceof Set ? (ids as Set<string>) : new Set(ids)
  return (stories as DirectoryStoryInput[]).filter((story) => {
    const id = (story as { id?: unknown } | null)?.id
    return typeof id === 'string' && allowed.has(id)
  })
}

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function nameKey(value: unknown): string {
  return clean(value).toLowerCase().replace(/\s+/g, ' ')
}

function leanOf(value: unknown): 'left' | 'center' | 'right' | null {
  const v = clean(value).toLowerCase()
  if (v === 'left' || v === 'center' || v === 'centre' || v === 'right') {
    return v === 'centre' ? 'center' : v
  }
  return null
}

/**
 * Count story-lean mentions for the whole snapshot. Each story adds one
 * mention per lean present among its labelled outlets; stories with no lean
 * label add nothing and are left out.
 */
export function buildChartLeanSplit(
  outlets: unknown,
  stories: unknown,
): MediaBiasChartLeanSplit {
  const byId = new Map<string, 'left' | 'center' | 'right'>()
  const byName = new Map<string, 'left' | 'center' | 'right'>()
  if (Array.isArray(outlets)) {
    for (const raw of outlets) {
      if (!raw || typeof raw !== 'object') continue
      const outlet = raw as DirectoryOutletInput
      const lean = leanOf(outlet.rating ?? outlet.leaning)
      if (!lean) continue
      const id = clean(outlet.id).toLowerCase()
      if (id && !byId.has(id)) byId.set(id, lean)
      const name = nameKey(outlet.name)
      if (name && !byName.has(name)) byName.set(name, lean)
    }
  }

  const counts = { left: 0, center: 0, right: 0 }
  let storyCount = 0
  const list = Array.isArray(stories) ? stories : []
  const seenStoryIds = new Set<string>()
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue
    const story = raw as DirectoryStoryInput & { id?: unknown }
    const id = clean(story.id)
    if (id) {
      if (seenStoryIds.has(id)) continue
      seenStoryIds.add(id)
    }
    const leans = new Set<'left' | 'center' | 'right'>()
    const entries = Array.isArray(story.outlets) ? story.outlets : []
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue
      const item = entry as { id?: unknown; name?: unknown }
      const entryId = clean(item.id).toLowerCase()
      const entryName = nameKey(item.name)
      const lean =
        (entryId ? byId.get(entryId) : undefined) ||
        (entryName ? byName.get(entryName) : undefined)
      if (lean) leans.add(lean)
    }
    if (leans.size === 0) continue
    storyCount += 1
    for (const lean of leans) counts[lean] += 1
  }
  const total = counts.left + counts.center + counts.right
  return {
    counts,
    total,
    percents: splitPercentages(counts),
    storyCount,
  }
}

export function buildMediaBiasChart(input: {
  outlets?: readonly DirectoryOutletInput[] | unknown
  stories?: readonly DirectoryStoryInput[] | unknown
  snapshotUpdatedAt?: unknown
}): MediaBiasChart {
  return {
    directory: buildOutletDirectory({
      outlets: input.outlets,
      stories: input.stories,
    }),
    snapshotDate: formatSnapshotDate(input.snapshotUpdatedAt),
    leanSplit: buildChartLeanSplit(input.outlets, input.stories),
  }
}

export function chartOutlets(chart: MediaBiasChart): DirectoryOutlet[] {
  return chart.directory.sections.flatMap((section) => section.outlets)
}
