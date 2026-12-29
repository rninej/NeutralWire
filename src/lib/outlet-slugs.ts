/**
 * outlet-slugs.ts — stable, readable URL slugs for /outlet/<slug> pages.
 *
 * Slugs come from the outlet name (for example "BBC News" → "bbc-news").
 * Four outlet names appear twice in the source registry with two ids; each
 * duplicate still gets its own stable slug by adding a number (-2, -3, …).
 * The assignment is deterministic: the outlet whose id matches the base slug,
 * then the lowest id, gets the base slug.
 */

import {
  buildOutletSlugLookupFromOutlets,
  buildOutletSlugs as buildOutletSlugsCore,
  slugifyOutletName as slugifyOutletNameCore,
} from './outlet-slugs-core.mjs'

export interface SlugOutlet {
  id?: unknown
  name?: unknown
}

export function slugifyOutletName(name: string): string {
  return slugifyOutletNameCore(name)
}

/** Map outlet id → unique slug. */
export function buildOutletSlugs(outlets: readonly SlugOutlet[] | unknown): Map<string, string> {
  return buildOutletSlugsCore(outlets) as Map<string, string>
}

/**
 * Duplicate outlet names in the registry: the legacy id keeps the -2 slug,
 * the id matching the base slug keeps the base slug. These four entries are
 * the only overrides needed to resolve slugs without loading the full list.
 */
const LEGACY_DUPLICATE_ID_SLUGS: Record<string, string> = {
  commondreams: 'common-dreams-2',
  thehill: 'the-hill-2',
  nationalreview: 'national-review-2',
  dailywire: 'the-daily-wire-2',
}

const LEGACY_DUPLICATE_NAME_SLUGS: Record<string, string> = {
  'common dreams': 'common-dreams-2',
  'the hill': 'the-hill-2',
  'national review': 'national-review-2',
  'the daily wire': 'the-daily-wire-2',
}

/** Slug for one source, derived from its name (no full registry import). */
export function outletSlugForSource(sourceId?: string, sourceName?: string): string | null {
  const id = (sourceId || '').toLowerCase().trim()
  if (id && LEGACY_DUPLICATE_ID_SLUGS[id]) return LEGACY_DUPLICATE_ID_SLUGS[id]
  const rawName = (sourceName || '').trim()
  if (rawName) {
    const nameKey = rawName.toLowerCase().replace(/\s+/g, ' ').trim()
    if (LEGACY_DUPLICATE_NAME_SLUGS[nameKey]) return LEGACY_DUPLICATE_NAME_SLUGS[nameKey]
    return slugifyOutletName(rawName)
  }
  if (id) return slugifyOutletName(id)
  return null
}

export interface OutletSlugLookup {
  /** Lowercase outlet id → slug. */
  byId: Map<string, string>
  /** Lowercase outlet name → slug. */
  byName: Map<string, string>
  /** Slug → { id, name }. */
  bySlug: Map<string, { id: string; name: string }>
}

export function buildOutletSlugLookup(outlets: readonly SlugOutlet[] | unknown): OutletSlugLookup {
  return buildOutletSlugLookupFromOutlets(outlets) as OutletSlugLookup
}
