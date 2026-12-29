/**
 * outlet-pages.ts — pure builders for /outlet/<slug> pages.
 *
 * Uses the same outlet list and story snapshot as /outlets and /data:
 * finds every story that includes the outlet, dedupes by story id, sorts
 * newest first, and keeps the most recent 20.
 */

import { buildOutletSlugs } from './outlet-slugs'
import { splitPercentages } from './lean-split.mjs'
import type { OutletLeaning } from './outlets-directory'

export const RECENT_OUTLET_STORIES = 20

/** Grouped outlet story list: compact pages, grouped by UTC day. */
export const OUTLET_STORY_LIST_PER_PAGE = 50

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

export interface OutletLeanShare {
  storyCount: number
  sharePercent: number
}

export interface OutletEvidence {
  storyCount: number
  latestSeen: number | null
  partnerLeans: Record<OutletLeaning, OutletLeanShare>
  tenPlusPartners: number
}

export interface OutletFaqItem {
  question: string
  answer: string
}

export interface OutletStoryGroup {
  date: string | null
  humanDate: string
  stories: OutletStoryItem[]
}

export interface OutletGroupedStoriesPage {
  page: number
  totalPages: number
  totalStories: number
  groups: OutletStoryGroup[]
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
  allStories: OutletStoryItem[]
  hasStoryCounts: boolean
  snapshotStoryCount: number
  evidence: OutletEvidence
}

export const OUTLET_LEANING_LABELS: Record<OutletLeaning, string> = {
  left: 'Left',
  center: 'Centre',
  right: 'Right',
}

const LEANING_LABELS = OUTLET_LEANING_LABELS
const LEANS: readonly OutletLeaning[] = ['left', 'center', 'right']
export const OUTLET_EVIDENCE_PARTNER_THRESHOLD = 10

function emptyEvidence(): OutletEvidence {
  return {
    storyCount: 0,
    latestSeen: null,
    partnerLeans: {
      left: { storyCount: 0, sharePercent: 0 },
      center: { storyCount: 0, sharePercent: 0 },
      right: { storyCount: 0, sharePercent: 0 },
    },
    tenPlusPartners: 0,
  }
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
    allStories: [],
    hasStoryCounts: false,
    snapshotStoryCount: 0,
    evidence: emptyEvidence(),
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

interface RawStoryOutlet {
  id?: unknown
  name?: unknown
}

/**
 * Count snapshot evidence for one outlet: its stories, the lean of partner
 * outlets in those story groups, and how many outlets shared at least 10
 * stories with it. Only existing snapshot rows are counted.
 */
export function buildOutletEvidence(
  outlets: unknown,
  stories: unknown,
  outlet: Pick<OutletPageData, 'id' | 'name'>,
): OutletEvidence {
  const evidence = emptyEvidence()
  if (!Array.isArray(stories)) return evidence

  const normalized = normalizeOutlets(outlets)
  const byId = new Map<string, NormalizedOutlet>()
  const byName = new Map<string, NormalizedOutlet>()
  for (const item of normalized) {
    const id = item.id.toLowerCase()
    if (!byId.has(id)) byId.set(id, item)
    const name = normalizeName(item.name)
    if (name && !byName.has(name)) byName.set(name, item)
  }
  const resolve = (raw: RawStoryOutlet): NormalizedOutlet | null => {
    if (!raw || typeof raw !== 'object') return null
    const id = str(raw.id).toLowerCase()
    const name = normalizeName(str(raw.name))
    return (id ? byId.get(id) : undefined) || (name ? byName.get(name) : undefined) || null
  }

  const selfId = outlet.id.toLowerCase()
  const selfName = normalizeName(outlet.name)
  const seenStoryIds = new Set<string>()
  const partnerShared = new Map<string, number>()
  const storiesWithPartnerLean: Record<OutletLeaning, number> = {
    left: 0,
    center: 0,
    right: 0,
  }

  for (const raw of stories as OutletPageStoryInput[]) {
    if (!raw || typeof raw !== 'object') continue
    const id = str(raw.id)
    const title = str(raw.title)
    if (!id || !title || seenStoryIds.has(id)) continue

    const entries = Array.isArray(raw.outlets) ? (raw.outlets as RawStoryOutlet[]) : []
    let hasSelf = false
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue
      const entryId = str(entry.id).toLowerCase()
      const entryName = normalizeName(str(entry.name))
      if (entryId === selfId || entryName === selfName) {
        hasSelf = true
        break
      }
    }
    if (!hasSelf) continue
    seenStoryIds.add(id)
    evidence.storyCount += 1
    const seen = Number(raw.latestSeen)
    if (Number.isFinite(seen) && seen > 0) {
      if (evidence.latestSeen === null || seen > evidence.latestSeen) evidence.latestSeen = seen
    }

    const partners = new Map<string, NormalizedOutlet>()
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue
      const entryId = str(entry.id).toLowerCase()
      const entryName = normalizeName(str(entry.name))
      if (entryId === selfId || entryName === selfName) continue
      const partner = resolve(entry)
      if (!partner || partner.id.toLowerCase() === selfId) continue
      partners.set(partner.id.toLowerCase(), partner)
    }
    const storyLeans = new Set<OutletLeaning>()
    for (const [partnerKey, partner] of partners) {
      storyLeans.add(partner.leaning)
      partnerShared.set(partnerKey, (partnerShared.get(partnerKey) || 0) + 1)
    }
    for (const lean of storyLeans) storiesWithPartnerLean[lean] += 1
  }

  const mentionTotal =
    storiesWithPartnerLean.left +
    storiesWithPartnerLean.center +
    storiesWithPartnerLean.right
  const percents = splitPercentages(storiesWithPartnerLean)
  for (const lean of LEANS) {
    const count = storiesWithPartnerLean[lean]
    evidence.partnerLeans[lean] = {
      storyCount: count,
      sharePercent: mentionTotal > 0 ? percents[lean] : 0,
    }
  }
  for (const count of partnerShared.values()) {
    if (count >= OUTLET_EVIDENCE_PARTNER_THRESHOLD) evidence.tenPlusPartners += 1
  }
  return evidence
}

/** Three plain FAQ questions and answers, shared by the page and its JSON-LD. */
export function buildOutletFaq(
  data: Pick<
    OutletPageData,
    'name' | 'label' | 'storyCount' | 'snapshotStoryCount'
  >,
): OutletFaqItem[] {
  const name = data.name
  const label = data.label
  const count = data.storyCount ?? 0
  const snapshot = data.snapshotStoryCount || 0
  const storyWord = count === 1 ? 'story' : 'stories'
  return [
    {
      question: 'What does the lean label mean here?',
      answer: `${name} has the label ${label} in NeutralWire data. A lean label describes the general editorial stance of an outlet, not the truth of a single story or its coverage on every topic.`,
    },
    {
      question: 'How is the label decided?',
      answer:
        'NeutralWire sets labels by hand in src/lib/news-sources.ts and roughly calibrates them against public AllSides and Media Bias/Fact Check ratings. A label is an editorial judgement, not a fact, and people can disagree.',
    },
    {
      question: 'Where do the numbers on this page come from?',
      answer: `They come from the NeutralWire snapshot of the newest ${snapshot} stories. We counted ${count} ${storyWord} for ${name}, the lean of other outlets in those story groups, and the outlets that shared at least 10 stories with ${name}. These are snapshot counts, not a judgement about what is true or which outlet is right.`,
    },
  ]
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
  const all = buildOutletStoryList(base, stories, Number.MAX_SAFE_INTEGER)
  return {
    ...base,
    ...list,
    allStories: all.recentStories,
    snapshotStoryCount: Array.isArray(stories) ? stories.length : 0,
    evidence: buildOutletEvidence(outlets, stories, base),
  }
}

function outletDateMeta(ms: number | null): { date: string | null; humanDate: string } {
  if (ms === null || !Number.isFinite(ms)) {
    return { date: null, humanDate: 'Date not in this snapshot' }
  }
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) {
    return { date: null, humanDate: 'Date not in this snapshot' }
  }
  return {
    date: d.toISOString().slice(0, 10),
    humanDate: d.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }),
  }
}

/** Group an already-filtered newest-first outlet story list by UTC day. */
export function buildOutletGroupedStoriesFromList(
  all: readonly OutletStoryItem[],
  page = 1,
  perPage = OUTLET_STORY_LIST_PER_PAGE,
): OutletGroupedStoriesPage {
  const size = Math.max(1, Math.floor(Number(perPage) || OUTLET_STORY_LIST_PER_PAGE))
  const totalPages = Math.max(1, Math.ceil(all.length / size))
  const current = Math.min(Math.max(1, Math.floor(Number(page) || 1)), totalPages)
  const slice = all.slice((current - 1) * size, current * size)
  const groups: OutletStoryGroup[] = []
  for (const story of slice) {
    const meta = outletDateMeta(story.latestSeen)
    let group = groups.find((g) => g.date === meta.date)
    if (!group) {
      group = { ...meta, stories: [] }
      groups.push(group)
    }
    group.stories.push(story)
  }
  return { page: current, totalPages, totalStories: all.length, groups }
}

/** Group one outlet's stories by UTC day into compact numbered pages. */
export function buildOutletGroupedStoriesPage(
  outlet: Pick<OutletPageData, 'id' | 'name'>,
  stories: unknown,
  page = 1,
  perPage = OUTLET_STORY_LIST_PER_PAGE,
): OutletGroupedStoriesPage {
  const all = buildOutletStoryList(outlet, stories, Number.MAX_SAFE_INTEGER).recentStories
  return buildOutletGroupedStoriesFromList(all, page, perPage)
}

export function outletPageHref(slug: string, page: number): string {
  const encoded = encodeURIComponent(slug)
  const n = Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1
  return n <= 1 ? `/outlet/${encoded}` : `/outlet/${encoded}/page/${n}`
}
