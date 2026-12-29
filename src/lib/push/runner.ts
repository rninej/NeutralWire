/**
 * runner.ts — scheduled web-push briefing dispatcher for GitHub Actions.
 *
 * This is the same timezone-aware briefing logic as /api/push/trigger-tz,
 * but it runs from a GitHub Actions workflow (or cron-job.org dispatch)
 * instead of a server route. It reuses the shared push modules:
 *   - story-dedup.ts (topicId + stemmed signature + near-duplicate guard)
 *   - briefing-payload.ts (size-guarded notification payload)
 *   - interest-engine.ts (learned per-device story scoring)
 *   - news-cache.ts (Firebase room reads)
 *   - firebase-server.ts (service-account REST access)
 *
 * Never sends the same story twice: global history is checked before and
 * written after each real send, and stories are removed from the pool for
 * later devices in the same run.
 */

import webpush from 'web-push'
import { firebaseDelete, firebaseRead, firebaseWrite } from '@/lib/firebase-server'
import { isVirtualCategory, readCachedNews } from '@/lib/news-cache'
import { buildBriefingPayload } from '@/lib/push/briefing-payload'
import {
  dropNearDuplicateTopics,
  isNearDuplicateSignature,
  titleSignature,
} from '@/lib/push/story-dedup'
import { readInterestProfile, scoreStoryDelta } from '@/lib/interest-engine'
import { VAPID_PRIVATE_KEY, VAPID_PUBLIC_KEY, VAPID_SUBJECT } from '@/lib/vapid'
import type { TopicArticle } from '@/lib/news-aggregator'
import type { Category } from '@/lib/news-sources'

export type BriefingSlot = 'morning' | 'lunch' | 'evening'

export interface PushSubscriptionRecord {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

export interface PushDevice {
  pushSubscription?: PushSubscriptionRecord
  pushIsStandalone?: boolean
  timezone?: string
  interests?: string[]
  engagement?: Record<string, { score: number; clicks: number }>
  sentSlotsToday?: Record<string, string>
  countryCode?: string
}

export interface PushTarget {
  deviceId: string
  slot: BriefingSlot
  dateKey: string
  subscription: PushSubscriptionRecord
  interests: string[]
  engagement: Record<string, { score: number; clicks: number }>
}

export interface PushRunOptions {
  dryRun?: boolean
  now?: Date
  origin?: string
  vapidPrivateKey?: string
}

export interface PushRunResult {
  dryRun: boolean
  totalDevices: number
  due: number
  sent: number
  failed: number
  message: string
  firstError?: string | null
}

const SLOT_TARGETS: Record<BriefingSlot, { hour: number; minute: number }> = {
  morning: { hour: 8, minute: 0 },
  lunch: { hour: 13, minute: 0 },
  evening: { hour: 20, minute: 0 },
}
const SLOT_WINDOW_MINUTES = 15
const HISTORY_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000
const NEAR_DUP_WINDOW_MS = 3 * 24 * 60 * 60 * 1000

const SLOT_LABELS: Record<BriefingSlot, string> = {
  morning: 'Morning Briefing',
  lunch: 'Lunch Briefing',
  evening: 'Evening Briefing',
}

const SECTOR_KEYWORDS: Record<string, string[]> = {
  politics: ['trump', 'biden', 'starmer', 'parliament', 'congress', 'senate', 'election', 'labour', 'conservative', 'government', 'minister', 'president', 'policy', 'cabinet', 'downing street', 'white house', 'supreme court', 'lawmaker', 'legislation'],
  world: ['ukraine', 'russia', 'putin', 'china', 'israel', 'gaza', 'hamas', 'iran', 'middle east', 'europe', 'nato', 'united nations', 'refugee', 'ceasefire', 'nuclear', 'war', 'conflict'],
  business: ['stock', 'market', 'economy', 'inflation', 'interest rate', 'federal reserve', 'gdp', 'recession', 'tariff', 'trade war', 'merger', 'earnings', 'ipo', 'oil price', 'wall street', 'banking', 'finance'],
  technology: ['ai ', 'artificial intelligence', 'openai', 'google', 'apple', 'microsoft', 'meta ', 'facebook', 'amazon', 'tesla', 'nvidia', 'chip', 'tiktok', 'elon musk', 'iphone', 'android', 'startup', 'crypto', 'bitcoin', 'cyber', 'hack'],
  science: ['nasa', 'spacex', 'rocket', 'mars', 'moon', 'space', 'astronaut', 'telescope', 'physics', 'chemistry', 'biology', 'genome', 'dna', 'researchers', 'scientists', 'discovery', 'breakthrough', 'climate', 'carbon', 'earthquake'],
  health: ['covid', 'pandemic', 'vaccine', 'hospital', 'nhs', 'fda', 'medicine', 'drug', 'pharma', 'cancer', 'disease', 'outbreak', 'virus', 'flu', 'mental health', 'diabetes', 'heart', 'stroke'],
  sports: ['premier league', 'champions league', 'world cup', 'nba', 'nfl', 'arsenal', 'chelsea', 'liverpool', 'cricket', 'rugby', 'golf', 'f1', 'boxing', 'ufc', 'olympics', 'football', 'tennis'],
}

const US_PATTERNS = [
  'trump', 'biden', 'harris', 'obama', 'gop', 'republican', 'democrat',
  'us congress', 'us senate', 'us house', 'scotus', 'white house',
  'capitol', 'pentagon', 'senator', 'congressman', 'us poll', 'us election',
  'us primary', 'us governor', 'senate hearing', 'house hearing',
  'fbi', 'cia', 'doj', 'us border', 'us military', 'us troops',
]

function localParts(timezone: string, now: Date): { hour: number; minute: number; dateKey: string } | null {
  if (!timezone) return null
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false,
    })
    const parts = formatter.formatToParts(now)
    const get = (type: string) => parts.find((p) => p.type === type)?.value || ''
    const hour = parseInt(get('hour'), 10)
    const minute = parseInt(get('minute'), 10)
    if (isNaN(hour) || isNaN(minute)) return null
    return { hour, minute, dateKey: `${get('year')}-${get('month')}-${get('day')}` }
  } catch {
    return null
  }
}

export function getSlotForLocalTime(
  timezone: string,
  now: Date = new Date(),
): { slot: BriefingSlot; dateKey: string } | null {
  const local = localParts(timezone, now)
  if (!local) return null
  const currentMin = local.hour * 60 + local.minute
  for (const slot of Object.keys(SLOT_TARGETS) as BriefingSlot[]) {
    const target = SLOT_TARGETS[slot]
    if (Math.abs(currentMin - (target.hour * 60 + target.minute)) <= SLOT_WINDOW_MINUTES) {
      return { slot, dateKey: local.dateKey }
    }
  }
  return null
}

function detectSectors(title: string): string[] {
  const text = title.toLowerCase()
  const matched = new Set<string>()
  for (const [sector, keywords] of Object.entries(SECTOR_KEYWORDS)) {
    for (const kw of keywords) {
      if (text.includes(kw)) {
        matched.add(sector)
        break
      }
    }
  }
  return Array.from(matched)
}

function scoreStoryForDevice(
  story: TopicArticle,
  interests: string[],
  engagement: Record<string, { score: number; clicks: number }>,
): number {
  let score = story.coverage * 2
  const sectors = detectSectors(story.title)
  for (const sector of sectors) {
    if (interests.includes(sector)) score += 30
    const eng = engagement[sector]
    if (eng) {
      if (eng.score > 0) score += eng.score * 0.3
      if (eng.score < 0) score -= Math.abs(eng.score) * 0.5
    }
  }
  const ageHours = (Date.now() - story.latestSeen) / (60 * 60 * 1000)
  if (ageHours < 6) score += 10
  else if (ageHours < 24) score += 5
  return score
}

async function loadCandidateStories(origin: string, dominantCountry: string): Promise<TopicArticle[]> {
  const categories: Category[] = [
    'mycountry', 'relevant', 'world', 'technology', 'business', 'science', 'top',
  ]
  const results = await Promise.allSettled(
    categories.map(async (cat) => {
      const country = isVirtualCategory(cat) ? dominantCountry : ''
      const cached = await readCachedNews(cat, country).catch(() => null)
      if (cached && Array.isArray(cached.topics)) {
        return cached.topics.filter((t) => t.coverage >= 1).slice(0, 5)
      }
      try {
        const res = await fetch(
          `${origin}/api/news?category=${cat}&country=${dominantCountry}&limit=5&minCoverage=1`,
          { cache: 'no-store' },
        )
        if (!res.ok) return []
        const data = (await res.json()) as { topics?: TopicArticle[] }
        return data.topics || []
      } catch {
        return []
      }
    }),
  )
  const all: TopicArticle[] = []
  for (const result of results) {
    if (result.status === 'fulfilled') all.push(...result.value)
  }
  const seen = new Set<string>()
  let candidates = all.filter((s) => {
    if (!s?.topicId || seen.has(s.topicId)) return false
    seen.add(s.topicId)
    return true
  })
  if (dominantCountry !== 'US') {
    candidates = candidates.filter((s) => {
      const t = s.title.toLowerCase()
      return !US_PATTERNS.some((p) => t.includes(p))
    })
  }
  return dropNearDuplicateTopics(candidates)
}

/**
 * Send (or dry-run print) all due timezone briefing pushes.
 * Dry-run reads the same data and builds the exact payloads but writes
 * nothing and sends nothing.
 */
export async function runPush(opts: PushRunOptions = {}): Promise<PushRunResult> {
  const dryRun = opts.dryRun === true
  const nowDate = opts.now ?? new Date()
  const now = nowDate.getTime()
  const origin = (opts.origin || process.env.NEXT_PUBLIC_SITE_URL || 'https://neutralwire.org').replace(/\/+$/, '')
  const base: PushRunResult = {
    dryRun, totalDevices: 0, due: 0, sent: 0, failed: 0, message: '',
  }

  const devices = await firebaseRead<Record<string, PushDevice>>('devices')
  if (!devices) {
    console.log('[push] No devices found')
    return { ...base, message: 'no devices' }
  }

  const toNotify: PushTarget[] = []
  let skipNoSub = 0
  let skipNotStandalone = 0
  let skipNotInWindow = 0
  let skipAlreadySent = 0
  const totalDevices = Object.keys(devices).length

  for (const [deviceId, device] of Object.entries(devices)) {
    if (!device?.pushSubscription?.endpoint) { skipNoSub++; continue }
    if (device.pushIsStandalone === false) { skipNotStandalone++; continue }
    const slotInfo = getSlotForLocalTime(device.timezone || 'UTC', nowDate)
    if (!slotInfo) { skipNotInWindow++; continue }
    if (device.sentSlotsToday?.[slotInfo.slot] === slotInfo.dateKey) { skipAlreadySent++; continue }
    toNotify.push({
      deviceId,
      slot: slotInfo.slot,
      dateKey: slotInfo.dateKey,
      subscription: device.pushSubscription,
      interests: device.interests || [],
      engagement: device.engagement || {},
    })
  }

  console.log(
    `[push] due=${toNotify.length} total=${totalDevices} noSub=${skipNoSub} notStandalone=${skipNotStandalone} notInWindow=${skipNotInWindow} alreadySent=${skipAlreadySent}`,
  )

  if (toNotify.length === 0) {
    return { ...base, totalDevices, due: 0, message: 'no devices due' }
  }

  const countryCounts: Record<string, number> = {}
  for (const target of toNotify) {
    const cc = devices[target.deviceId]?.countryCode || 'GB'
    countryCounts[cc] = (countryCounts[cc] || 0) + 1
  }
  const dominantCountry =
    Object.entries(countryCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'GB'

  const candidates = await loadCandidateStories(origin, dominantCountry)
  if (candidates.length === 0) {
    console.log('[push] No stories after filter')
    return { ...base, totalDevices, due: toNotify.length, message: 'no stories' }
  }

  const globalHistory = (await firebaseRead<Record<string, number>>('notification-sent-history')) || {}
  const sentSet = new Set<string>()
  const prunedHistory: Record<string, number> = {}
  let prunedCount = 0
  for (const [key, ts] of Object.entries(globalHistory)) {
    if (now - ts < HISTORY_MAX_AGE_MS) {
      sentSet.add(key)
      prunedHistory[key] = ts
    } else {
      prunedCount++
    }
  }
  if (prunedCount > 0 && !dryRun) {
    await firebaseWrite('notification-sent-history', prunedHistory).catch(() => {})
    console.log(`[push] Pruned ${prunedCount} old history entries`)
  }

  const recentSigEntries: string[] = []
  for (const [key, ts] of Object.entries(prunedHistory)) {
    if (key.includes(' ') && typeof ts === 'number' && now - ts <= NEAR_DUP_WINDOW_MS) {
      recentSigEntries.push(key)
    }
  }

  const freshStories = candidates.filter((s) => {
    if (sentSet.has(s.topicId)) return false
    const sig = titleSignature(s.title)
    if (sig && sentSet.has(sig)) return false
    if (sig && recentSigEntries.some((stored) => isNearDuplicateSignature(s.title, stored))) {
      return false
    }
    return true
  })

  if (freshStories.length === 0) {
    console.log('[push] All stories already sent — skipping')
    return { ...base, totalDevices, due: toNotify.length, message: 'all stories already sent' }
  }

  let notifLike = true
  try {
    const storedFlag = await firebaseRead<boolean | string>('featureFlags/notifLike')
    if (storedFlag === false || storedFlag === 'false') notifLike = false
  } catch { /* default on */ }

  let smartPersonalization = true
  try {
    const stored = await firebaseRead<boolean | string>('featureFlags/smartPersonalization')
    if (stored === false || stored === 'false') smartPersonalization = false
  } catch { /* default on */ }

  if (!dryRun) {
    const key = opts.vapidPrivateKey ?? VAPID_PRIVATE_KEY
    if (!key) {
      console.log('[push] Skipped: VAPID_PRIVATE_KEY is not set')
      return { ...base, totalDevices, due: toNotify.length, message: 'VAPID_PRIVATE_KEY missing' }
    }
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, key)
  }

  let sent = 0
  let failed = 0
  let firstError: string | null = null
  const runTopicIds = new Set<string>()
  const runSignatures: string[] = []
  const pool = [...freshStories]

  for (const target of toNotify) {
    // Fresh pool for this device: no story used earlier in this run.
    const available = pool.filter((s) => {
      if (runTopicIds.has(s.topicId)) return false
      const sig = titleSignature(s.title)
      if (sig && runSignatures.some((stored) => isNearDuplicateSignature(s.title, stored))) {
        return false
      }
      return true
    })
    if (available.length === 0) {
      console.log(`[push] No fresh story left for ${target.deviceId.slice(0, 8)} (${target.slot})`)
      continue
    }

    if (!dryRun) {
      const deviceNow = await firebaseRead<Record<string, string>>(
        `devices/${target.deviceId}/sentSlotsToday`,
      )
      if (deviceNow?.[target.slot] === target.dateKey) {
        console.log(`[push] Race: ${target.slot} already sent to ${target.deviceId.slice(0, 8)}`)
        continue
      }
    }

    const engineProfile = smartPersonalization
      ? await readInterestProfile(target.deviceId).catch(() => null)
      : null
    const scored = available.map((s) => ({
      story: s,
      score: scoreStoryForDevice(s, target.interests, target.engagement)
        + (engineProfile ? scoreStoryDelta(s, engineProfile).score : 0),
    }))
    scored.sort((a, b) => b.score - a.score)
    const best = scored[0].story
    const bestSig = titleSignature(best.title)

    const ogImageUrl = best.imageUrl
      ? `${origin}/api/og-image?topicId=${encodeURIComponent(best.topicId)}&title=${encodeURIComponent(best.title.slice(0, 80))}&leanLeft=${best.leanLeft}&leanCenter=${best.leanCenter}&leanRight=${best.leanRight}&imageUrl=${encodeURIComponent(best.imageUrl)}`
      : null

    const payload = buildBriefingPayload({
      title: SLOT_LABELS[target.slot],
      body: best.title.slice(0, 100),
      url: `/?topic=${best.topicId}`,
      origin,
      image: ogImageUrl,
      tag: `briefing-${target.slot}`,
      notifId: `tz_${target.dateKey}_${target.slot}_${target.deviceId.slice(-6)}`,
      likeButton: notifLike,
    })

    if (dryRun) {
      console.log(
        `[dry-run] push -> device=${target.deviceId.slice(0, 8)} slot=${target.slot} topic=${best.topicId}`,
      )
      console.log(payload)
      runTopicIds.add(best.topicId)
      if (bestSig) runSignatures.push(bestSig)
      sent++
      continue
    }

    try {
      await firebaseWrite(
        `devices/${target.deviceId}/sentSlotsToday/${target.slot}`,
        target.dateKey,
      )
      await webpush.sendNotification(
        target.subscription as webpush.PushSubscription,
        payload,
        { TTL: 3600, urgency: 'high' },
      )
      sent++
      runTopicIds.add(best.topicId)
      if (bestSig) runSignatures.push(bestSig)
      await firebaseWrite(`notification-sent-history/${best.topicId}`, now).catch(() => {})
      if (bestSig) {
        await firebaseWrite(`notification-sent-history/${bestSig}`, now).catch(() => {})
      }
      await firebaseWrite(`archive/${best.topicId}`, { ...best, archivedAt: now }).catch(() => {})
      console.log(
        `[push] sent -> device=${target.deviceId.slice(0, 8)} slot=${target.slot} topic=${best.topicId} title="${best.title.slice(0, 80)}"`,
      )
      await new Promise((r) => setTimeout(r, 100))
    } catch (err) {
      failed++
      const msg = err instanceof Error ? err.message : String(err)
      if (!firstError) firstError = msg
      console.warn(`[push] Failed ${target.deviceId.slice(0, 8)} (${target.slot}): ${msg}`)
      await firebaseDelete(`devices/${target.deviceId}/sentSlotsToday/${target.slot}`)
    }
  }

  return {
    dryRun,
    totalDevices,
    due: toNotify.length,
    sent,
    failed,
    firstError,
    message: dryRun ? 'dry run complete (nothing sent)' : 'dispatch complete',
  }
}
