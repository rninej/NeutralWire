/**
 * outlet-pages.ts — pure builders for /outlet/<slug> pages.
 *
 * Uses the same outlet list and story snapshot as /outlets and /data:
 * finds every story that includes the outlet, dedupes by story id, sorts
 * newest first, and keeps the most recent 20.
 */

import { buildOutletSlugs } from './outlet-slugs'
import type { OutletLeaning } from './outlets-directory'

export const RECENT_OUTLET_STORIES = 20

export interface OutletPageOutletInput {
  id?: unknown
  name?: unknown
  rating?: unknown
  leaning?: unknown
  homepage?: unknown
  country?: unknown
}

export interface OutletPageStoryInput {
  id?: unknown
  title?: unknown
  latestSeen?: unknown
  outlets?: unknown
}

export interface OutletStoryItem {
  id: string
  title: string
  latestSeen: number | null
}

export interface OutletPageData {
  id: string
  name: string
  slug: string
  leaning: OutletLeaning
  label: string
  homepage: string
  country: string
  storyCount: number | null
  recentStories: OutletStoryItem[]
  hasStoryCounts: boolean
}

const LEANING_LABELS: Record<OutletLeaning, string> = {
  left: 'Left',
  center: 'Centre',
  right: 'Right',
}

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

interface NormalizedOutlet {
  id: string
  name: string
  leaning: OutletLeaning
  homepage: string
  country: string
}

/** Valid, deduped outlets with a label, in registry order. */
export function normalizeOutlets(outlets: unknown): NormalizedOutlet[] {
  const list = Array.isArray(outlets) ? (outlets as OutletPageOutletInput[]) : []
  const seen = new Set<string>()
  const out: NormalizedOutlet[] = []
  for (const source of list) {
    if (!source || typeof source !== 'object') continue
    const id = str(source.id)
    const name = str(source.name)
    if (!id || !name) continue
    const key = id.toLowerCase()
    if (seen.has(key)) continue
    const leaning = normalizeLeaning(source.rating ?? source.leaning)
    if (!leaning) continue
    seen.add(key)
    out.push({
      id,
      name,
      leaning,
      homepage: str(source.homepage),
      country: str(source.country),
    })
  }
  return out
}

export function getOutletBySlug(
  outlets: unknown,
  slug: string,
): OutletPageData | null {
  const normalized = normalizeOutlets(outlets)
  const slugs = buildOutletSlugs(normalized)
  const outlet = normalized.find((o) => slugs.get(o.id) === slug)
  if (!outlet) return null
  return {
    ...outlet,
    slug,
    label: LEANING_LABELS[outlet.leaning],
    storyCount: null,
    recentStories: [],
    hasStoryCounts: false,
  }
}

function storyOutletKeys(story: OutletPageStoryInput): Set<string> {
  const entries = Array.isArray(story?.outlets) ? story.outlets : []
  const keys = new Set<string>()
  for (const raw of entries) {
    const entry =
      raw && typeof raw === 'object' ? (raw as { id?: unknown; name?: unknown }) : null
    if (!entry) continue
    const id = str(entry.id).toLowerCase()
    const name = normalizeName(str(entry.name))
    if (id) keys.add(`id:${id}`)
    if (name) keys.add(`name:${name}`)
  }
  return keys
}

/**
 * Find stories for one outlet, newest first. Each story id counts once even
 * if it has two articles from the same outlet. Missing `latestSeen` sorts
 * last and is returned as null, never as an invented date.
 */
export function buildOutletStoryList(
  outlet: Pick<OutletPageData, 'id' | 'name'>,
  stories: unknown,
  limit = RECENT_OUTLET_STORIES,
): { storyCount: number | null; recentStories: OutletStoryItem[]; hasStoryCounts: boolean } {
  if (!Array.isArray(stories)) {
    return { storyCount: null, recentStories: [], hasStoryCounts: false }
  }
  const seenIds = new Set<string>()
  const matches: OutletStoryItem[] = []
  const idKey = `id:${outlet.id.toLowerCase()}`
  const nameKey = `name:${normalizeName(outlet.name)}`

  for (const raw of stories as OutletPageStoryInput[]) {
    if (!raw || typeof raw !== 'object') continue
    const id = str(raw.id)
    const title = str(raw.title)
    if (!id || !title || seenIds.has(id)) continue
    seenIds.add(id)
    const keys = storyOutletKeys(raw)
    if (!keys.has(idKey) && !keys.has(nameKey)) continue
    const seen = Number(raw.latestSeen)
    matches.push({
      id,
      title,
      latestSeen: Number.isFinite(seen) && seen > 0 ? seen : null,
    })
  }

  matches.sort((a, b) => {
    const at = a.latestSeen ?? -Infinity
    const bt = b.latestSeen ?? -Infinity
    if (at !== bt) return bt - at
    return a.id.localeCompare(b.id)
  })

  return {
    storyCount: matches.length,
    recentStories: matches.slice(0, Math.max(0, limit)),
    hasStoryCounts: true,
  }
}

export function buildOutletPageData(
  outlets: unknown,
  stories: unknown,
  slug: string,
  limit = RECENT_OUTLET_STORIES,
): OutletPageData | null {
  const base = getOutletBySlug(outlets, slug)
  if (!base) return null
  const list = buildOutletStoryList(base, stories, limit)
  return { ...base, ...list }
}
