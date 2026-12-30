#!/usr/bin/env node
/**
 * Build-time open-data download.
 * Reads the same public/data/ snapshot the site ships plus the outlet labels
 * in src/lib/news-sources.ts, and writes public/data/open-data.json.
 * No request-time work.
 */
import fs from 'node:fs'
import path from 'node:path'
import { buildOpenData, parseNewsSources } from '../src/lib/open-data-core.mjs'
import { buildRelatedStories } from '../src/lib/story-related.mjs'
import {
  buildStoryCompares,
  COMPARE_SNAPSHOT_STORY_LIMIT,
} from '../src/lib/compare-story-core.mjs'
import { buildDailyReports, buildWeeklyReports } from '../src/lib/reports-core.mjs'
import { buildDateArchive } from '../src/lib/date-archive-core.mjs'
import { buildOutletStoriesIndex } from '../src/lib/outlet-stories-core.mjs'
import { buildOutletSlugLookupFromOutlets } from '../src/lib/outlet-slugs-core.mjs'
import { buildFeedCatalog } from '../src/lib/feeds-core.mjs'
import { buildHubCatalog } from '../src/lib/hubs-core.mjs'
import { writeLlmsFiles } from './build-llms.mjs'

const ROOT = process.cwd()
const DATA_DIR = path.join(ROOT, 'public', 'data')
const STORIES_DIR = path.join(DATA_DIR, 'stories')
const OUT_FILE = path.join(DATA_DIR, 'open-data.json')

function main() {
  if (!fs.existsSync(path.join(DATA_DIR, 'manifest.json'))) {
    console.error('[open-data] public/data/manifest.json is missing; run export-static-data first')
    process.exit(1)
  }

  const manifest = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'manifest.json'), 'utf8'))
  const sourcesText = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'news-sources.ts'), 'utf8')
  const sources = parseNewsSources(sourcesText)

  const stories = []
  if (fs.existsSync(STORIES_DIR)) {
    const files = fs
      .readdirSync(STORIES_DIR)
      .filter((name) => name.endsWith('.json'))
      .sort()
    for (const file of files) {
      try {
        const raw = JSON.parse(fs.readFileSync(path.join(STORIES_DIR, file), 'utf8'))
        const topic = raw?.topic || raw
        if (topic && topic.topicId && topic.title) {
          stories.push({ id: file.replace(/\.json$/, ''), topic })
        }
      } catch {
        // Skip a malformed snapshot file; the rest of the dataset stays usable.
      }
    }
  }

  const openData = buildOpenData({
    sources,
    stories,
    generatedAt: new Date().toISOString(),
    snapshotUpdatedAt: manifest.updatedAt || '',
  })

  fs.writeFileSync(OUT_FILE, JSON.stringify(openData))
  console.log(
    `[open-data] wrote ${outletsLine(openData)} to public/data/open-data.json (${(
      fs.statSync(OUT_FILE).size / 1024
    ).toFixed(0)} KB)`,
  )

  // Full newest-first id list for /story/[id] generateStaticParams. Every
  // story in the snapshot gets a static page; keeps the story page build-time
  // reader to one small file instead of open-data.json.
  const storyRows = (openData.stories || [])
    .map((s) => ({ id: String(s?.id || '').trim(), latestSeen: Number(s?.latestSeen) }))
    .filter((s) => /^[A-Za-z0-9_-]+$/.test(s.id) && s.id.length > 0)
    .sort((a, b) => {
      const at = Number.isFinite(a.latestSeen) && a.latestSeen > 0 ? a.latestSeen : -Infinity
      const bt = Number.isFinite(b.latestSeen) && b.latestSeen > 0 ? b.latestSeen : -Infinity
      if (at !== bt) return bt - at
      return a.id.localeCompare(b.id)
    })
  const storyIds = storyRows.map((s) => s.id)
  const latestSeenById = new Map(storyRows.map((s) => [s.id, s.latestSeen]))
  // Daily coverage reports for the last 30 days. Keep every report story id
  // in the page list too, even if a future snapshot adds an id only there.
  const reports = buildDailyReports(openData)
  fs.writeFileSync(
    path.join(DATA_DIR, 'reports.json'),
    JSON.stringify({ updatedAt: new Date().toISOString(), days: reports.days }),
  )
  console.log(`[open-data] wrote ${reports.days.length} daily report day pages to public/data/reports.json`)

  // ISO-week reports for the same 30-day window. The week pages carry the
  // summary maths; the full week story list feeds /feed/week/<key>.xml.
  const weekly = buildWeeklyReports(openData)
  const weeklyFile = path.join(DATA_DIR, 'weekly.json')
  fs.writeFileSync(
    weeklyFile,
    JSON.stringify({
      updatedAt: new Date().toISOString(),
      weeks: weekly.weeks.map(({ stories: _stories, ...week }) => week),
    }),
  )
  console.log(
    `[open-data] wrote ${weekly.weeks.length} weekly report pages to public/data/weekly.json (${(
      fs.statSync(weeklyFile).size / 1024
    ).toFixed(0)} KB)`,
  )

  const reportStoryIds = []
  for (const day of reports.days) {
    for (const story of day.topStories) {
      if (!reportStoryIds.includes(story.id)) reportStoryIds.push(story.id)
    }
  }
  const allPageIds = [...storyIds]
  for (const id of reportStoryIds) {
    if (!allPageIds.includes(id)) allPageIds.push(id)
  }
  // Keep the complete list newest-first, including any report-only ids.
  allPageIds.sort((a, b) => {
    const at = latestSeenById.get(a) ?? -Infinity
    const bt = latestSeenById.get(b) ?? -Infinity
    if (at !== bt) return bt - at
    return a.localeCompare(b)
  })
  fs.writeFileSync(
    path.join(DATA_DIR, 'story-pages.json'),
    JSON.stringify({ updatedAt: new Date().toISOString(), storyIds: allPageIds }),
  )
  console.log(
    `[open-data] wrote ${allPageIds.length} story-page ids (${allPageIds.length - storyIds.length} report-only stories) to public/data/story-pages.json`,
  )

  // Related story links: built only from the story ids that become static
  // story pages, so every related link resolves to a real page (never 404).
  const topicById = new Map(stories.map((s) => [s.id, s.topic]))
  const pageStories = allPageIds
    .map((id) => {
      const topic = topicById.get(id)
      if (!topic || !topic.title) return null
      return {
        id,
        title: topic.title,
        latestSeen: topic.latestSeen,
        articles: Array.isArray(topic.articles) ? topic.articles : [],
      }
    })
    .filter(Boolean)
  const related = buildRelatedStories(pageStories, 3)
  fs.writeFileSync(
    path.join(DATA_DIR, 'story-related.json'),
    JSON.stringify({ updatedAt: new Date().toISOString(), stories: related }),
  )
  console.log(`[open-data] wrote related stories for ${Object.keys(related).length} story pages`)

  // Outlet comparison links for each built story page. Pair selection and
  // counts use the newest 1,000 stories, matching the compare pages; links
  // are emitted for every story page so older pages get the same block.
  const compares = buildStoryCompares(
    openData,
    allPageIds,
    storyIds.slice(0, COMPARE_SNAPSHOT_STORY_LIMIT),
  )
  fs.writeFileSync(
    path.join(DATA_DIR, 'story-compares.json'),
    JSON.stringify({ updatedAt: new Date().toISOString(), ...compares }),
  )
  console.log(
    `[open-data] wrote compare links for ${Object.keys(compares.stories).length} story pages`,
  )

  // Dated archive: every snapshot story grouped by its UTC latestSeen date.
  const dateArchive = buildDateArchive(openData)
  fs.writeFileSync(
    path.join(DATA_DIR, 'date-archive.json'),
    JSON.stringify({ updatedAt: new Date().toISOString(), ...dateArchive }),
  )
  console.log(
    `[open-data] wrote ${dateArchive.days.length} dated archive day pages covering ${dateArchive.days.reduce((sum, day) => sum + day.storyCount, 0)} stories`,
  )

  // Built outlet slugs: story and week pages link only these outlets, so
  // /outlet/<slug> links never point at a page that was not generated.
  const builtOutlets = (Array.isArray(openData.outlets) ? openData.outlets : []).filter((outlet) => {
    if (!outlet || typeof outlet !== 'object') return false
    if (typeof outlet.id !== 'string' || !outlet.id.trim()) return false
    if (typeof outlet.name !== 'string' || !outlet.name.trim()) return false
    const rating = typeof outlet.rating === 'string' ? outlet.rating.toLowerCase() : ''
    return rating === 'left' || rating === 'center' || rating === 'centre' || rating === 'right'
  })
  const outletSlugLookup = buildOutletSlugLookupFromOutlets(builtOutlets)
  fs.writeFileSync(
    path.join(DATA_DIR, 'outlet-slugs.json'),
    JSON.stringify({
      updatedAt: new Date().toISOString(),
      byId: Object.fromEntries(outletSlugLookup.byId),
      byName: Object.fromEntries(outletSlugLookup.byName),
    }),
  )
  console.log(
    `[open-data] wrote outlet slug index for ${outletSlugLookup.bySlug.size} built outlet pages`,
  )

  // Per-outlet story index for outlet story lists and story page "More from" links.
  const outletStories = buildOutletStoriesIndex(openData, new Set(allPageIds))
  fs.writeFileSync(
    path.join(DATA_DIR, 'outlet-stories.json'),
    JSON.stringify({ updatedAt: new Date().toISOString(), ...outletStories }),
  )
  console.log(
    `[open-data] wrote outlet story index for ${Object.keys(outletStories.outlets).length} outlets`,
  )

  // Static RSS feeds: newest 30 outlet stories, newest 30 shared pair stories
  // and every story for each dated archive day. The route handlers only read
  // this one prebuilt catalog, keeping the static build fast.
  const feeds = buildFeedCatalog(openData, {
    outletStories,
    dateArchive,
    weeklyReports: weekly,
    compareIds: storyIds.slice(0, COMPARE_SNAPSHOT_STORY_LIMIT),
    updatedAt: new Date().toISOString(),
  })
  // Country and topic hubs. The country feeds are added to the same feed
  // catalog so /feeds/, the country feed route and build validation share one
  // source of truth.
  const hubs = buildHubCatalog(openData, stories, feeds.pairs, {
    updatedAt: new Date().toISOString(),
  })
  const hubsFile = path.join(DATA_DIR, 'hubs.json')
  fs.writeFileSync(
    hubsFile,
    JSON.stringify({ updatedAt: hubs.updatedAt, countries: hubs.countries, topics: hubs.topics }),
  )
  console.log(
    `[open-data] wrote ${hubs.countries.length} country hubs and ${hubs.topics.length} topic hubs to public/data/hubs.json (${(
      fs.statSync(hubsFile).size / 1024
    ).toFixed(0)} KB)`,
  )

  const feedsFile = path.join(DATA_DIR, 'feeds.json')
  fs.writeFileSync(
    feedsFile,
    JSON.stringify({ ...feeds, countries: hubs.countryFeeds }),
  )
  console.log(
    `[open-data] wrote ${feeds.outlets.length} outlet feeds, ${hubs.countryFeeds.length} country feeds, ${feeds.pairs.length} compare pair feeds, ${feeds.dates.length} date feeds and ${feeds.weeks.length} weekly feeds to public/data/feeds.json (${(
      fs.statSync(feedsFile).size / 1024
    ).toFixed(0)} KB)`,
  )

  const llms = writeLlmsFiles(ROOT)
  console.log(
    `[open-data] wrote public/llms.txt and public/llms-full.txt for ${llms.stories} stories and ${llms.outlets} outlets`,
  )
}

function outletsLine(data) {
  return `${data.outletCount} outlets, ${data.storyCount} stories`
}

main()
