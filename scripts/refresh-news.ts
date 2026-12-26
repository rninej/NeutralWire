/**
 * Scheduled news refresh for GitHub Actions (zero Vercel function runs).
 * Rebuilds the key Firebase rooms, archives + indexes fresh topics,
 * pre-generates summaries, refreshes due custom feeds; then the workflow
 * runs scripts/export-static-data.mjs to update public/data/.
 * Secrets: FIREBASE_SERVICE_ACCOUNT (required). AI keys are optional.
 */
import { aggregateCategory, shortenLongTitles } from '../src/lib/news-aggregator'
import { refreshCategory } from '../src/lib/news-cache'
import { aggregateMyCountryViaGdelt } from '../src/lib/gdelt-aggregator'
import { sourcesForCountry } from '../src/lib/country-detect'
import { preGenerateSummaries } from '../src/lib/summary-generate'
import { trimTopicForArchive, snapshotArchived, markSnapshotArchived } from '../src/lib/topic-archive'
import { buildSearchIndexEntry } from '../src/lib/search-index'
import { firebaseWrite, firebasePatch } from '../src/lib/firebase-server'
import type { Category } from '../src/lib/news-sources'

async function main() {
  const t0 = Date.now()
  const hour = new Date().getUTCHours()
  const rotation: Category[] = ['world', 'politics', 'business', 'technology', 'science', 'health', 'sports']
  const rotated = rotation[hour % rotation.length]
  const countrySourceIds = sourcesForCountry('GB')
  const jobs = [
    { cat: 'relevant' as Category, country: 'GB', room: 'relevant__GB', my: false },
    { cat: 'top' as Category, country: '', room: 'top', my: false },
    { cat: rotated, country: '', room: rotated, my: false },
    { cat: 'mycountry' as Category, country: 'GB', room: 'mycountry__GB', my: true },
  ].map((j) => ({
    ...j,
    raw: refreshCategory(j.cat, j.country, async () => {
      if (j.my) {
        const r = await aggregateMyCountryViaGdelt(j.country, 60)
        await shortenLongTitles(r.topics)
        return r
      }
      return aggregateCategory(j.cat, {
        limit: 60,
        minCoverage: 1,
        countrySourceIds: j.my ? countrySourceIds : [],
        countryCode: j.country,
      })
    }),
  }))
  const settled = await Promise.allSettled(jobs.map((j) => j.raw))
  for (let i = 0; i < jobs.length; i++) {
    const s = settled[i]
    console.log(jobs[i].room, s.status === 'fulfilled' ? (s.value?.topics?.length || 0) : 'failed')
  }
  for (const j of jobs) {
    try {
      const payload = await j.raw
      const snapshotAt = payload?.updatedAt || 0
      if (!payload?.topics?.length) continue
      if (snapshotArchived(j.room, snapshotAt)) continue
      const topics = payload.topics.filter((t) => t?.topicId)
      for (let i = 0; i < topics.length; i += 8) {
        const batch = topics.slice(i, i + 8)
        await Promise.allSettled(batch.map((topic) => firebaseWrite(`archive/${topic.topicId}`, { ...trimTopicForArchive(topic), archivedAt: Date.now() })))
        const indexPatch: Record<string, ReturnType<typeof buildSearchIndexEntry>> = {}
        for (const topic of batch) indexPatch[topic.topicId] = buildSearchIndexEntry(topic)
        await firebasePatch('searchIndex', indexPatch).catch(() => {})
      }
      markSnapshotArchived(j.room, snapshotAt)
    } catch (err) {
      console.warn('[refresh-news] archive pass failed:', j.room, err)
    }
  }
  try {
    const freshTopics = settled.flatMap((s) => (s.status === 'fulfilled' && s.value?.topics ? s.value.topics : []))
    if (freshTopics.length) {
      const generated = await preGenerateSummaries(freshTopics)
      console.log('[refresh-news] summaries generated:', generated)
    }
  } catch (err) {
    console.warn('[refresh-news] summary generation failed:', err)
  }
  try {
    const { customTopicsDueForRefresh, fillCustomTopic } = await import('../src/lib/custom-topics')
    const due = await customTopicsDueForRefresh(4)
    for (const topicId of due) {
      const left = 240_000 - (Date.now() - t0)
      if (left < 10_000) break
      try {
        await fillCustomTopic(topicId, { aiFilter: true, mode: 'background', budgetMs: Math.min(45_000, left - 5000) })
      } catch (err) {
        console.warn('[refresh-news] custom feed failed:', topicId, err)
      }
    }
  } catch (err) {
    console.warn('[refresh-news] custom feeds pass failed:', err)
  }
  console.log(`[refresh-news] done in ${Date.now() - t0}ms`)
}

main().then(() => process.exit(0)).catch((err) => {
  console.error('[refresh-news] fatal:', err)
  process.exit(1)
})
