/**
 * compare-pages.ts — pure builders for /compare/<outlet-a>-vs-<outlet-b> pages.
 *
 * Pairs are chosen from the data: every outlet pair is counted by the number
 * of stories both outlets covered in the snapshot. Pairs with at least
 * COMPARE_PAIR_THRESHOLD shared stories get a page, capped at
 * COMPARE_PAIR_CAP pairs so the static build stays fast.
 */

import { buildOutletSlugs } from './outlet-slugs'
import { normalizeOutlets } from './outlet-pages'
import type { OutletLeaning } from './outlets-directory'

export const COMPARE_PAIR_THRESHOLD = 10
export const COMPARE_PAIR_CAP = 200
export const COMPARE_STORY_LIMIT = 10
/**
 * Compare pages stay based on the newest 1,000 stories so existing compare
 * URLs and pair counts do not change when older story pages are added.
 */
export const COMPARE_SNAPSHOT_STORY_LIMIT = 1000

export const COMPARE_LEANING_LABELS: Record<OutletLeaning, string> = {
  left: 'Left',
  center: 'Centre',
  right: 'Right',
}

export interface CompareOutlet {
  id: string
  name: string
  slug: string
  leaning: OutletLeaning
  label: string
  country: string
  homepage: string
}

export interface CompareStoryOutletInput {
  id?: unknown
  name?: unknown
  sourceId?: unknown
  sourceName?: unknown
  headline?: unknown
  title?: unknown
  url?: unknown
}

export interface CompareStoryInput {
  id?: unknown
  title?: unknown
  latestSeen?: unknown
  outlets?: unknown
}

export interface CompareSharedStory {
  id: string
  title: string
  latestSeen: number | null
  headlineA: string
  headlineB: string
}

export interface ComparePair {
  key: string
  a: CompareOutlet
  b: CompareOutlet
  sharedCount: number
}

export interface ComparePageData extends ComparePair {
  stories: CompareSharedStory[]
  snapshotStoryCount: number
  threshold: number
}

export interface CompareDataset {
  snapshotStoryCount: number
  threshold: number
  cap: number
  totalPairsAboveThreshold: number
  pairs: ComparePair[]
  pages: ComparePageData[]
  pageByKey: Map<string, ComparePageData>
  pairsByOutletId: Map<string, ComparePair[]>
}

export interface BuildCompareOptions {
  threshold?: number
  cap?: number
  storyLimit?: number
}

const STORY_ID_RE = /^[A-Za-z0-9_-]+$/

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim()
}

function storyTimestamp(value: unknown): number | null {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : null
}

interface RawCoverage {
  id: string
  name: string
  headline: string
}

function compareStoryInput(story: unknown): {
  id: string
  title: string
  latestSeen: number | null
  coverage: RawCoverage[]
} | null {
  if (!story || typeof story !== 'object') return null
  const raw = story as CompareStoryInput
  const id = str(raw.id)
  const title = str(raw.title)
  if (!id || !STORY_ID_RE.test(id) || !title) return null
  const coverage: RawCoverage[] = []
  const entries = Array.isArray(raw.outlets) ? raw.outlets : []
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue
    const item = entry as CompareStoryOutletInput
    const outletId = str(item.id).toLowerCase()
    const name = normalizeKey(str(item.name))
    if (!outletId && !name) continue
    coverage.push({
      id: outletId,
      name,
      headline: str(item.headline) || str(item.title),
    })
  }
  return { id, title, latestSeen: storyTimestamp(raw.latestSeen), coverage }
}

function pureOutlet(outlet: CompareOutlet): CompareOutlet {
  return {
    id: outlet.id,
    name: outlet.name,
    slug: outlet.slug,
    leaning: outlet.leaning,
    label: outlet.label,
    country: outlet.country,
    homepage: outlet.homepage,
  }
}

interface InternalPair {
  key: string
  a: CompareOutlet
  b: CompareOutlet
  sharedCount: number
  stories: CompareSharedStory[]
}

/**
 * Build all chosen comparison pairs and their up-to-10 newest shared stories.
 * Stories are deduped by id. A story counts once per outlet even if the outlet
 * has more than one article in that story. Pairs with no shared stories are
 * never emitted.
 */
export function buildComparePages(
  outletInputs: unknown,
  storiesInput: unknown,
  opts: BuildCompareOptions = {},
): CompareDataset {
  const threshold = Math.max(1, Math.floor(opts.threshold ?? COMPARE_PAIR_THRESHOLD))
  const cap = Math.max(0, Math.floor(opts.cap ?? COMPARE_PAIR_CAP))
  const storyLimit = Math.max(0, Math.floor(opts.storyLimit ?? COMPARE_STORY_LIMIT))

  const normalized = normalizeOutlets(outletInputs)
  const slugs = buildOutletSlugs(normalized)
  const outletById = new Map<string, CompareOutlet>()
  const outletByName = new Map<string, CompareOutlet>()
  for (const outlet of normalized) {
    const slug = slugs.get(outlet.id)
    if (!slug) continue
    const entry: CompareOutlet = {
      id: outlet.id,
      name: outlet.name,
      slug,
      leaning: outlet.leaning,
      label: COMPARE_LEANING_LABELS[outlet.leaning],
      country: outlet.country,
      homepage: outlet.homepage,
    }
    outletById.set(outlet.id.toLowerCase(), entry)
    const nameKey = normalizeKey(outlet.name)
    if (nameKey && !outletByName.has(nameKey)) outletByName.set(nameKey, entry)
  }

  const storyList = Array.isArray(storiesInput) ? storiesInput : []
  const seenStories = new Set<string>()
  const pairMap = new Map<string, InternalPair>()
  let snapshotStoryCount = 0

  for (const rawStory of storyList) {
    const story = compareStoryInput(rawStory)
    if (!story || seenStories.has(story.id)) continue
    // Count the story only once it is valid, even if just one outlet has it.
    seenStories.add(story.id)
    snapshotStoryCount += 1

    const matched = new Map<string, CompareOutlet & { headline: string }>()
    for (const item of story.coverage) {
      const outlet =
        (item.id ? outletById.get(item.id) : undefined) ||
        (item.name ? outletByName.get(item.name) : undefined)
      if (!outlet) continue
      if (!matched.has(outlet.id)) {
        matched.set(outlet.id, { ...outlet, headline: item.headline })
      } else if (!matched.get(outlet.id)!.headline && item.headline) {
        matched.get(outlet.id)!.headline = item.headline
      }
    }
    const covered = [...matched.values()]
    if (covered.length < 2) continue

    for (let i = 0; i < covered.length; i++) {
      for (let j = i + 1; j < covered.length; j++) {
        const first = covered[i]
        const second = covered[j]
        const a = first.slug <= second.slug ? first : second
        const b = first.slug <= second.slug ? second : first
        const key = `${a.slug}-vs-${b.slug}`
        let pair = pairMap.get(key)
        if (!pair) {
          pair = {
            key,
            a: pureOutlet(a),
            b: pureOutlet(b),
            sharedCount: 0,
            stories: [],
          }
          pairMap.set(key, pair)
        }
        pair.sharedCount += 1
        pair.stories.push({
          id: story.id,
          title: story.title,
          latestSeen: story.latestSeen,
          headlineA: a.headline,
          headlineB: b.headline,
        })
      }
    }
  }

  const above = [...pairMap.values()]
    .filter((pair) => pair.sharedCount >= threshold && pair.sharedCount > 0)
    .sort((x, y) => {
      if (x.sharedCount !== y.sharedCount) return y.sharedCount - x.sharedCount
      if (x.a.name !== y.a.name) return x.a.name.localeCompare(y.a.name)
      if (x.b.name !== y.b.name) return x.b.name.localeCompare(y.b.name)
      return x.key.localeCompare(y.key)
    })

  const chosen = above.slice(0, cap)
  const pairs: ComparePair[] = []
  const pages: ComparePageData[] = []
  const pageByKey = new Map<string, ComparePageData>()
  const pairsByOutletId = new Map<string, ComparePair[]>()

  for (const internal of chosen) {
    const sortedStories = [...internal.stories].sort((x, y) => {
      const xt = x.latestSeen ?? -Infinity
      const yt = y.latestSeen ?? -Infinity
      if (xt !== yt) return yt - xt
      return x.id.localeCompare(y.id)
    })
    const pair: ComparePair = {
      key: internal.key,
      a: internal.a,
      b: internal.b,
      sharedCount: internal.sharedCount,
    }
    const page: ComparePageData = {
      ...pair,
      stories: sortedStories.slice(0, storyLimit),
      snapshotStoryCount,
      threshold,
    }
    pairs.push(pair)
    pages.push(page)
    pageByKey.set(pair.key, page)
    for (const outlet of [pair.a, pair.b]) {
      const list = pairsByOutletId.get(outlet.id) ?? []
      list.push(pair)
      pairsByOutletId.set(outlet.id, list)
    }
  }

  return {
    snapshotStoryCount,
    threshold,
    cap,
    totalPairsAboveThreshold: above.length,
    pairs,
    pages,
    pageByKey,
    pairsByOutletId,
  }
}

/**
 * Find up to `limit` compare pages whose two outlets both appear in a story
 * group. Uses the dataset's chosen pairs (already sorted by shared count),
 * so the result only contains pairs that exist in the snapshot. Returns an
 * empty list when the story has fewer than two matching outlets or no pair.
 */
export function findComparePairsForStory(
  dataset: CompareDataset,
  storyOutlets: unknown,
  limit = 3,
): ComparePair[] {
  const max = Math.max(0, Math.floor(limit))
  if (max === 0 || !Array.isArray(storyOutlets)) return []

  const ids = new Set<string>()
  const names = new Set<string>()
  for (const raw of storyOutlets) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as CompareStoryOutletInput
    const id = str(item.sourceId ?? item.id).toLowerCase()
    const name = normalizeKey(str(item.sourceName ?? item.name))
    // Prefer the outlet id when it exists. Only fall back to the name for
    // articles without an id, so duplicate outlet names stay separate.
    if (id) ids.add(id)
    else if (name) names.add(name)
  }
  if (ids.size === 0 && names.size === 0) return []

  const matches = (outlet: CompareOutlet) =>
    ids.has(outlet.id.toLowerCase()) || names.has(normalizeKey(outlet.name))

  const out: ComparePair[] = []
  for (const pair of dataset.pairs) {
    if (out.length >= max) break
    if (matches(pair.a) && matches(pair.b)) out.push(pair)
  }
  return out
}
