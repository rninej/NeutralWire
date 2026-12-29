/**
 * outlets-directory.ts — pure builder for the /outlets page.
 *
 * Groups the tracked outlet list into left / centre / right sections, counts
 * how many stories in the latest snapshot mention each outlet, and sorts each
 * section by that count (biggest first). No Next or Firebase imports so the
 * grouping can be unit-tested with bun test.
 */

import { buildOutletSlugs } from './outlet-slugs'

export type OutletLeaning = 'left' | 'center' | 'right'

export interface DirectoryOutletInput {
  id?: unknown
  name?: unknown
  homepage?: unknown
  rating?: unknown
  leaning?: unknown
  country?: unknown
}

export interface DirectoryStoryInput {
  outlets?: unknown
}

export interface DirectoryOutlet {
  id: string
  name: string
  slug: string
  leaning: OutletLeaning
  homepage: string
  country: string
  /** Stories in the snapshot that include this outlet, or null when no snapshot was given. */
  storyCount: number | null
}

export interface OutletSection {
  leaning: OutletLeaning
  label: string
  outlets: DirectoryOutlet[]
  total: number
}

export interface OutletDirectory {
  sections: OutletSection[]
  totalOutlets: number
  split: Record<OutletLeaning, number>
  hasStoryCounts: boolean
  storyTotal: number | null
}

export const OUTLET_LEANINGS: { leaning: OutletLeaning; label: string }[] = [
  { leaning: 'left', label: 'Left' },
  { leaning: 'center', label: 'Centre' },
  { leaning: 'right', label: 'Right' },
]

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/\s+/g, ' ').trim()
}

function normalizeLeaning(value: unknown): OutletLeaning | null {
  const v = str(value).toLowerCase()
  if (v === 'left' || v === 'center' || v === 'centre' || v === 'right') {
    return v === 'centre' ? 'center' : (v as OutletLeaning)
  }
  return null
}

export function buildOutletDirectory(opts: {
  outlets?: readonly DirectoryOutletInput[] | unknown
  stories?: readonly DirectoryStoryInput[] | unknown
}): OutletDirectory {
  const outletInputs = Array.isArray(opts.outlets)
    ? (opts.outlets as DirectoryOutletInput[])
    : []
  const stories = Array.isArray(opts.stories)
    ? (opts.stories as DirectoryStoryInput[])
    : null
  const hasStoryCounts = stories !== null

  // Count each tracked outlet once per story, even if a story has two
  // articles from the same outlet or two spellings of the outlet name.
  const storyOutletKeys: Set<string>[] = []
  if (stories) {
    for (const story of stories) {
      const entries = Array.isArray(story?.outlets) ? story.outlets : []
      const keys = new Set<string>()
      for (const raw of entries) {
        const entry = raw && typeof raw === 'object' ? (raw as { id?: unknown; name?: unknown }) : null
        if (!entry) continue
        const id = str(entry.id).toLowerCase()
        const name = normalizeName(str(entry.name))
        if (id) keys.add(`id:${id}`)
        if (name) keys.add(`name:${name}`)
      }
      storyOutletKeys.push(keys)
    }
  }

  const seen = new Set<string>()
  const tracked: {
    id: string
    name: string
    leaning: OutletLeaning
    homepage: string
    country: string
  }[] = []

  for (const source of outletInputs) {
    if (!source || typeof source !== 'object') continue
    const id = str(source.id)
    const name = str(source.name)
    if (!id || !name) continue
    // One outlet gets one section. Duplicate registry rows keep the first.
    const key = id.toLowerCase()
    if (seen.has(key)) continue
    // An outlet with no valid label stays out of all three sections rather
    // than being guessed or listed twice.
    const leaning = normalizeLeaning(source.rating ?? source.leaning)
    if (!leaning) continue
    seen.add(key)
    tracked.push({
      id,
      name,
      leaning,
      homepage: str(source.homepage),
      country: str(source.country),
    })
  }

  const slugs = buildOutletSlugs(tracked)
  const grouped: Record<OutletLeaning, DirectoryOutlet[]> = {
    left: [],
    center: [],
    right: [],
  }

  for (const outlet of tracked) {
    let storyCount: number | null = null
    if (storyOutletKeys.length > 0) {
      const idKey = `id:${outlet.id.toLowerCase()}`
      const nameKey = `name:${normalizeName(outlet.name)}`
      let count = 0
      for (const keys of storyOutletKeys) {
        if (keys.has(idKey) || keys.has(nameKey)) count += 1
      }
      storyCount = count
    } else if (hasStoryCounts) {
      storyCount = 0
    }

    grouped[outlet.leaning].push({
      ...outlet,
      slug: slugs.get(outlet.id) ?? outlet.id.toLowerCase(),
      storyCount,
    })
  }

  const sections: OutletSection[] = OUTLET_LEANINGS.map(({ leaning, label }) => {
    const outlets = [...grouped[leaning]].sort((a, b) => {
      const diff = (b.storyCount ?? -1) - (a.storyCount ?? -1)
      if (diff !== 0) return diff
      return a.name.localeCompare(b.name)
    })
    return { leaning, label, outlets, total: outlets.length }
  })

  const split: Record<OutletLeaning, number> = {
    left: grouped.left.length,
    center: grouped.center.length,
    right: grouped.right.length,
  }

  return {
    sections,
    totalOutlets: sections.reduce((sum, section) => sum + section.total, 0),
    split,
    hasStoryCounts,
    storyTotal: stories ? stories.length : null,
  }
}
