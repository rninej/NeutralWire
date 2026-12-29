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

export interface MediaBiasChart {
  directory: OutletDirectory
  snapshotDate: string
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
  }
}

export function chartOutlets(chart: MediaBiasChart): DirectoryOutlet[] {
  return chart.directory.sections.flatMap((section) => section.outlets)
}
