/**
 * outlet-slugs-core.mjs — pure outlet slug builder shared by the TS helper and
 * build-open-data.mjs (which writes public/data/outlet-slugs.json).
 */

function str(value) {
  return typeof value === 'string' ? value.trim() : ''
}

export function slugifyOutletName(name) {
  const base = String(name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return base || 'outlet'
}

function uniqueOutlets(outlets) {
  const list = Array.isArray(outlets) ? outlets : []
  const byId = new Map()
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
export function buildOutletSlugs(outlets) {
  const groups = new Map()
  for (const outlet of uniqueOutlets(outlets)) {
    const base = slugifyOutletName(outlet.name)
    const list = groups.get(base)
    if (list) list.push(outlet)
    else groups.set(base, [outlet])
  }
  const slugs = new Map()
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

/** Lowercase lookup used by story and week pages to avoid dead outlet links. */
export function buildOutletSlugLookupFromOutlets(outlets) {
  const unique = uniqueOutlets(outlets)
  const slugs = buildOutletSlugs(unique)
  const byId = new Map()
  const byName = new Map()
  const bySlug = new Map()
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
