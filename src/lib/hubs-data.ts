/**
 * hubs-data.ts — build-time reader for public/data/hubs.json.
 * Shared by /countries/, /country/<slug>/, /topics/ and /topic/<slug>/.
 */
import fs from 'node:fs'
import path from 'node:path'
import { splitPercentages } from './lean-split.mjs'

const DATA_DIR = path.join(process.cwd(), 'public', 'data')

export type HubLean = 'left' | 'center' | 'right'

export interface HubLeanSplit {
  counts: Record<HubLean, number>
  total: number
  percents: Record<HubLean, number>
}

export interface HubOutlet {
  id: string
  name: string
  slug: string
  leaning: HubLean
  label: string
  homepage: string
  storyCount: number
}

export interface HubStory {
  id: string
  title: string
  latestSeen: number
  outletCount: number
  counts: Record<HubLean, number>
}

export interface HubComparePair {
  key: string
  a: { id: string; name: string; slug: string }
  b: { id: string; name: string; slug: string }
  sharedCount: number
}

export interface HubBase {
  pagePath: string
  outletCount: number
  storyCount: number
  latestSeen: number
  leanSplit: HubLeanSplit
  outlets: HubOutlet[]
  widestStories: HubStory[]
  latestStories: HubStory[]
}

export interface CountryHub extends HubBase {
  code: string
  slug: string
  name: string
  feedPath: string
  topComparePairs: HubComparePair[]
}

export interface TopicHub extends HubBase {
  slug: string
  category: string
  label: string
}

export interface HubCatalog {
  updatedAt: string
  countries: CountryHub[]
  topics: TopicHub[]
}

let cached: HubCatalog | undefined

function emptyCatalog(): HubCatalog {
  return { updatedAt: '', countries: [], topics: [] }
}

function normalizeHub<T extends HubBase>(hub: T): T {
  const split = hub?.leanSplit
  const counts = {
    left: Number(split?.counts?.left) || 0,
    center: Number(split?.counts?.center) || 0,
    right: Number(split?.counts?.right) || 0,
  }
  return {
    ...hub,
    leanSplit: {
      counts,
      total: counts.left + counts.center + counts.right,
      percents: splitPercentages(counts),
    },
  }
}

export function readHubCatalog(): HubCatalog {
  if (cached) return cached
  try {
    const file = path.join(DATA_DIR, 'hubs.json')
    if (!fs.existsSync(file)) {
      cached = emptyCatalog()
      return cached
    }
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<HubCatalog>
    cached = {
      updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : '',
      countries: Array.isArray(raw?.countries)
        ? raw.countries.map((hub) => normalizeHub(hub))
        : [],
      topics: Array.isArray(raw?.topics)
        ? raw.topics.map((hub) => normalizeHub(hub))
        : [],
    }
  } catch {
    cached = emptyCatalog()
  }
  return cached
}

export function readCountryHub(slug: string): CountryHub | null {
  return readHubCatalog().countries.find((hub) => hub.slug === slug) || null
}

export function readTopicHub(slug: string): TopicHub | null {
  return readHubCatalog().topics.find((hub) => hub.slug === slug) || null
}
