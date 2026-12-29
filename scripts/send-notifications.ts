/**
 * send-notifications.ts — scheduled push briefing + email digest runner.
 *
 * Runs from .github/workflows/notifications.yml (cron-job.org dispatch,
 * workflow_dispatch, or the 30-minute cron fallback). It reuses the shared
 * code in src/lib: the push briefing runner, story dedup, the email digest
 * sweep, and Firebase REST access. No server route and no Vercel needed.
 *
 * Modes:
 *   --dry-run / DRY_RUN=1   read what is due and print the exact payloads /
 *                           digest details; send nothing and write nothing.
 *                           With no Firebase credentials it falls back to a
 *                           clearly labelled preview built from the live
 *                           public news feed and a sample device/subscriber.
 *   --job=all|push|digest   choose the job (default: all).
 *
 * Required Actions secrets for real sends:
 *   FIREBASE_SERVICE_ACCOUNT  read devices, subscribers and news rooms
 *   VAPID_PRIVATE_KEY         sign web-push notifications
 *   RESEND_API_KEY            send digest email via Resend
 * Optional: DIGEST_FROM_EMAIL, GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY
 */

import { runPush, type BriefingSlot } from '../src/lib/push/runner'
import {
  digestSweep,
  gatherStories,
  generateNewsletter,
  isCatchupDue,
  isDue,
  type DigestSubscriber,
} from '../src/lib/digest'
import { firebaseRead } from '../src/lib/firebase-server'
import { buildBriefingPayload } from '../src/lib/push/briefing-payload'
import { dropNearDuplicateTopics } from '../src/lib/push/story-dedup'
import type { TopicArticle } from '../src/lib/news-aggregator'

const ORIGIN = (process.env.NEXT_PUBLIC_SITE_URL || 'https://neutralwire.org').replace(/\/+$/, '')
const ATTEMPT_SPACING_MS = 90 * 60 * 1000

function envFlag(value: string | undefined): boolean {
  return ['1', 'true', 'yes', 'on'].includes(String(value || '').trim().toLowerCase())
}

function hasFirebaseCredentials(): boolean {
  return Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT ||
      process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
      process.env.FIREBASE_SERVICE_ACCOUNT_BASE64 ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS,
  )
}

function maskEmail(email: string): string {
  const [name, domain] = email.split('@')
  if (!domain) return '***'
  return `${name.slice(0, 1)}***@${domain}`
}

async function runDigestDryRun(): Promise<{ due: number; printed: number }> {
  const subscribers =
    (await firebaseRead<Record<string, DigestSubscriber>>('digestSubscribers')) || {}
  const now = new Date()
  const due = Object.entries(subscribers).filter(
    ([id, sub]) =>
      id &&
      sub?.email &&
      sub.prefs?.enabled !== false &&
      (!sub.lastAttemptAt || now.getTime() - sub.lastAttemptAt > ATTEMPT_SPACING_MS) &&
      (isDue(sub, now) || isCatchupDue(sub, now)),
  )
  const batch = due.slice(0, 5)
  console.log(`[dry-run] digest due=${due.length} processing=${batch.length} (cap 5)`)
  let printed = 0
  for (const [accountId, sub] of batch) {
    const stories = await gatherStories(accountId, { excludeSent: true })
    if (stories.length === 0) {
      console.log(`[dry-run] digest to=${maskEmail(sub.email)} account=${accountId}: no stories`)
      continue
    }
    const newsletter = await generateNewsletter(sub.email, stories, { accountId })
    if (!newsletter) {
      console.log(`[dry-run] digest to=${maskEmail(sub.email)} account=${accountId}: no newsletter`)
      continue
    }
    console.log(
      `[dry-run] digest -> to=${maskEmail(sub.email)} account=${accountId} subject="${newsletter.subject}" stories=${stories.length} htmlBytes=${newsletter.html.length}`,
    )
    for (const s of stories) {
      console.log(`  - ${s.topicId}: ${s.title.slice(0, 100)}`)
    }
    printed++
  }
  return { due: due.length, printed }
}

async function fetchPreviewStories(): Promise<TopicArticle[]> {
  const res = await fetch(`${ORIGIN}/api/news?category=top&limit=8&minCoverage=1`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw new Error(`live news fetch HTTP ${res.status}`)
  const data = (await res.json()) as { topics?: TopicArticle[] }
  const topics = (data.topics || []).filter((t) => t?.topicId && t?.title)
  return dropNearDuplicateTopics(topics)
}

async function previewWithoutFirebase(job: string): Promise<void> {
  console.log(
    '[notifications] dry-run preview: FIREBASE_SERVICE_ACCOUNT is not set, so no real devices or subscribers were read.',
  )
  const stories = await fetchPreviewStories()
  if (stories.length === 0) {
    console.log('[notifications] Preview found no stories from the live public feed.')
    return
  }
  const hour = new Date().getUTCHours()
  const slot: BriefingSlot = hour < 10 ? 'morning' : hour < 16 ? 'lunch' : 'evening'
  const label = slot === 'morning' ? 'Morning Briefing' : slot === 'lunch' ? 'Lunch Briefing' : 'Evening Briefing'

  if (job === 'all' || job === 'push') {
    const story = stories[0]
    const image = story.imageUrl
      ? `${ORIGIN}/api/og-image?topicId=${encodeURIComponent(story.topicId)}&title=${encodeURIComponent(story.title.slice(0, 80))}&leanLeft=${story.leanLeft}&leanCenter=${story.leanCenter}&leanRight=${story.leanRight}&imageUrl=${encodeURIComponent(story.imageUrl)}`
      : null
    const payload = buildBriefingPayload({
      title: label,
      body: story.title.slice(0, 100),
      url: `/?topic=${story.topicId}`,
      origin: ORIGIN,
      image,
      tag: `briefing-${slot}`,
      notifId: `dryrun_preview_${slot}_000000`,
      likeButton: true,
    })
    console.log('[dry-run] push preview (sample device, real story from the live public feed):')
    console.log(`[dry-run] push -> device=preview slot=${slot} topic=${story.topicId}`)
    console.log(payload)
  }

  if (job === 'all' || job === 'digest') {
    const picked = stories.slice(0, 5)
    const newsletter = await generateNewsletter('preview@example.invalid', picked, {
      accountId: 'preview',
    })
    if (newsletter) {
      console.log('[dry-run] digest preview (sample subscriber, real stories from the live public feed):')
      console.log(
        `[dry-run] digest -> to=p***@example.invalid account=preview subject="${newsletter.subject}" stories=${picked.length} htmlBytes=${newsletter.html.length}`,
      )
      for (const s of picked) {
        console.log(`  - ${s.topicId}: ${s.title.slice(0, 100)}`)
      }
    }
  }
}

async function main(): Promise<void> {
  const t0 = Date.now()
  const args = process.argv.slice(2)
  const jobArg = args.find((a) => a.startsWith('--job='))?.split('=')[1]
  const rawJob = (jobArg || process.env.JOB || 'all').trim().toLowerCase()
  const job = rawJob === 'push' || rawJob === 'digest' || rawJob === 'all' ? rawJob : ''
  const dryRun = args.includes('--dry-run') || envFlag(process.env.DRY_RUN)

  if (!job) {
    console.log(`[notifications] Unknown JOB="${rawJob}". Use all, push, or digest.`)
    return
  }

  console.log(
    `[notifications] start job=${job} dryRun=${dryRun} at ${new Date().toISOString()}`,
  )

  if (dryRun) {
    if (!hasFirebaseCredentials()) {
      await previewWithoutFirebase(job)
      console.log(`[notifications] dry-run done in ${Date.now() - t0}ms (nothing sent)`)
      return
    }
    if (job === 'all' || job === 'push') {
      console.log('[notifications] dry-run push: no sends, no writes')
      const res = await runPush({ dryRun: true, origin: ORIGIN })
      console.log(
        `[notifications] dry-run push summary: due=${res.due} wouldSend=${res.sent} skipped="${res.message}"`,
      )
    }
    if (job === 'all' || job === 'digest') {
      console.log('[notifications] dry-run digest: no sends, no writes')
      const res = await runDigestDryRun()
      console.log(
        `[notifications] dry-run digest summary: due=${res.due} printed=${res.printed}`,
      )
    }
    console.log(`[notifications] dry-run done in ${Date.now() - t0}ms (nothing sent)`)
    return
  }

  if (!hasFirebaseCredentials()) {
    console.log(
      '[notifications] Skipped: FIREBASE_SERVICE_ACCOUNT is not set. Add the Actions secret to run notifications.',
    )
    return
  }

  if (job === 'all' || job === 'push') {
    if (!process.env.VAPID_PRIVATE_KEY) {
      console.log(
        '[notifications] Skipped push: VAPID_PRIVATE_KEY is not set. Add it as an Actions secret.',
      )
    } else {
      const res = await runPush({
        dryRun: false,
        origin: ORIGIN,
        vapidPrivateKey: process.env.VAPID_PRIVATE_KEY,
      })
      console.log(
        `[notifications] push summary: due=${res.due} sent=${res.sent} failed=${res.failed} totalDevices=${res.totalDevices}${res.firstError ? ` firstError="${res.firstError}"` : ''}`,
      )
    }
  }

  if (job === 'all' || job === 'digest') {
    if (!process.env.RESEND_API_KEY) {
      console.log(
        '[notifications] Skipped digest: RESEND_API_KEY is not set. Add it as an Actions secret.',
      )
    } else {
      const res = await digestSweep({
        catchup: true,
        cap: 5,
        trigger: 'github-actions',
        excludeSent: true,
      })
      console.log(
        `[notifications] digest summary: due=${res.due} sent=${res.sent} outboxed=${res.outboxed}`,
      )
    }
  }

  console.log(`[notifications] done in ${Date.now() - t0}ms`)
}

main().catch((err) => {
  console.error('[notifications] fatal:', err)
  process.exit(1)
})
