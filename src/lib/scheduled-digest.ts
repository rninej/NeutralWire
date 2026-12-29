/**
 * scheduled-digest.ts — digest sweep used by the GitHub Actions scheduler.
 *
 * Wraps the existing digest engine (src/lib/digest.ts) with a strict
 * "never send the same story twice" filter: every story in
 * digestSubscribers/<id>/sentTopics is removed before an email is built.
 * The existing /api/digest routes keep their original behaviour.
 */

import { firebaseRead, firebaseWrite } from '@/lib/firebase-server'
import {
  deliverDigest,
  gatherStories,
  generateNewsletter,
  isCatchupDue,
  isDue,
  markSent,
  type DigestSubscriber,
} from '@/lib/digest'
import type { TopicArticle } from '@/lib/news-aggregator'

const ATTEMPT_SPACING_MS = 90 * 60 * 1000

/** Subscribers that are due now (slot or catch-up) and past attempt spacing. */
export async function listDueDigestSubscribers(
  now = new Date(),
): Promise<Array<[string, DigestSubscriber]>> {
  const subscribers =
    (await firebaseRead<Record<string, DigestSubscriber>>('digestSubscribers')) || {}
  return Object.entries(subscribers).filter(
    ([id, sub]) =>
      id &&
      sub?.email &&
      sub.prefs?.enabled !== false &&
      (!sub.lastAttemptAt || now.getTime() - sub.lastAttemptAt > ATTEMPT_SPACING_MS) &&
      (isDue(sub, now) || isCatchupDue(sub, now)),
  )
}

/** Gather stories for a subscriber and drop any already emailed to them. */
export async function gatherFreshStories(accountId: string): Promise<TopicArticle[]> {
  const [stories, sentTopics] = await Promise.all([
    gatherStories(accountId),
    firebaseRead<Record<string, { n?: number; ts?: number; clicked?: boolean }>>(
      `digestSubscribers/${accountId}/sentTopics`,
    ).catch(() => null),
  ])
  const sent = sentTopics || {}
  return stories.filter((s) => !sent[s.topicId]?.n)
}

async function recordSentTopics(accountId: string, stories: TopicArticle[]): Promise<void> {
  try {
    const path = `digestSubscribers/${accountId}/sentTopics`
    const existing =
      (await firebaseRead<Record<string, { n?: number; ts?: number; clicked?: boolean }>>(path)) || {}
    const now = Date.now()
    for (const s of stories) {
      const cur = existing[s.topicId] || {}
      existing[s.topicId] = { n: (cur.n || 0) + 1, ts: now, clicked: cur.clicked || false }
    }
    const entries = Object.entries(existing)
    const keep =
      entries.length > 60
        ? entries.sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0)).slice(0, 60)
        : entries
    await firebaseWrite(path, Object.fromEntries(keep))
  } catch {
    // bookkeeping only — never block the send path
  }
}

/** One scheduled digest sweep with strict story de-duplication. */
export async function runScheduledDigest(
  opts: { catchup?: boolean; cap?: number; trigger?: string } = {},
): Promise<{ due: number; sent: number; outboxed: number }> {
  const cap = Math.max(1, opts.cap ?? 5)
  const now = new Date()
  const due = await listDueDigestSubscribers(now)
  const batch = due.slice(0, cap)
  let sent = 0
  let outboxed = 0
  const perSub: string[] = []

  for (const [accountId, sub] of batch) {
    try {
      await firebaseWrite(`digestSubscribers/${accountId}/lastAttemptAt`, Date.now()).catch(() => {})
      const stories = await gatherFreshStories(accountId)
      if (stories.length === 0) {
        perSub.push(`${accountId}:no-stories`)
        continue
      }
      const newsletter = await generateNewsletter(sub.email, stories, { accountId })
      if (!newsletter) {
        perSub.push(`${accountId}:newsletter-null`)
        continue
      }
      const result = await deliverDigest(accountId, sub.email, newsletter)
      if (result.sent) {
        await markSent(accountId)
        await recordSentTopics(accountId, stories)
        await firebaseWrite(`digestSubscribers/${accountId}/lastFailure`, null).catch(() => {})
        perSub.push(`${accountId}:sent`)
        console.log(
          `[digest] sent -> to=${sub.email.slice(0, 1)}***@${sub.email.split('@')[1] || ''} account=${accountId} subject="${newsletter.subject}" stories=${stories.length}`,
        )
        sent++
      } else {
        perSub.push(`${accountId}:outboxed:${result.failureSlug || 'unknown'}`)
        console.log(
          `[digest] outboxed -> account=${accountId} reason=${result.failureSlug || 'unknown'}`,
        )
        outboxed++
      }
    } catch (err) {
      console.warn(`[digestSweep] failed for ${accountId}:`, err)
      perSub.push(`${accountId}:error`)
    }
  }

  await firebaseWrite(`digestSweeps/${Date.now()}`, {
    trigger: opts.trigger || 'github-actions',
    catchup: !!opts.catchup,
    due: due.length,
    processed: batch.length,
    sent,
    outboxed,
    perSub: perSub.slice(0, 10),
  }).catch(() => {})

  return { due: due.length, sent, outboxed }
}
