/**
 * outlet-slugs.ts — stable, readable URL slugs for /outlet/<slug> pages.
 *
 * Slugs come from the outlet name (for example "BBC News" → "bbc-news").
 * Four outlet names appear twice in the source registry with two ids; each
 * duplicate still gets its own stable slug by adding a number (-2, -3, …).
 * The assignment is deterministic: the outlet whose id matches the base slug,
 * then the lowest id, gets the base slug.
 */

export interface SlugOutlet {
  id?: unknown
  name?: unknown
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export function slugifyOutletName(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return base || 'outlet'
}

function uniqueOutlets(outlets: readonly SlugOutlet[] | unknown): { id: string; name: string }[] {
  const list = Array.isArray(outlets) ? (outlets as SlugOutlet[]) : []
  const byId = new Map<string, { id: string; name: string }>()
  for (const source of list) {
    if (!source || typeof source !== 'object') continue
    const id = str(source.id)
    const name = str(source.name)
    if (!id || !name || byId.has(id)) continue
    byId.set(id, { id, name })
  }
  return [...byId.values()]
}

/** Map outlet id → unique slug. */
export function buildOutletSlugs(outlets: readonly SlugOutlet[] | unknown): Map<string, string> {
  const groups = new Map<string, { id: string; name: string }[]>()
  for (const outlet of uniqueOutlets(outlets)) {
    const base = slugifyOutletName(outlet.name)
    const list = groups.get(base)
    if (list) list.push(outlet)
    else groups.set(base, [outlet])
  }

  const slugs = new Map<string, string>()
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
  const unique = uniqueOutlets(outlets)
  const slugs = buildOutletSlugs(unique)
  const byId = new Map<string, string>()
  const byName = new Map<string, string>()
  const bySlug = new Map<string, { id: string; name: string }>()
  for (const outlet of unique) {
    const slug = slugs.get(outlet.id)
    if (!slug) continue
    byId.set(outlet.id.toLowerCase(), slug)
    const nameKey = outlet.name.toLowerCase().replace(/\s+/g, ' ').trim()
    if (nameKey && !byName.has(nameKey)) byName.set(nameKey, slug)
    bySlug.set(slug, outlet)
  }
  return { byId, byName, bySlug }
}
