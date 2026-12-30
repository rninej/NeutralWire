/**
 * story-seo.ts — build-time metadata and schema.org JSON-LD for story pages.
 * Pure helpers so the page build and unit tests use the same output.
 */
import type { Metadata } from 'next'
import type { TopicArticle } from '@/lib/news-aggregator'
import { isUsefulSummary } from '@/lib/story-quality'
import { plainSummaryText } from '@/lib/summary-sections'
import { outletSlugForSource } from '@/lib/outlet-slugs'
import { storyCardPath } from '@/lib/share-card'
import { plural } from '@/lib/plural'
import {
  SITE_URL,
  SITE_NAME,
  SITE_LOGO_URL,
  ogImageForTopic,
  heroImageForUrl,
} from '@/lib/site'

export function storyCanonicalUrl(id: string): string {
  return `${SITE_URL}/story/${encodeURIComponent(id)}`
}

/**
 * Outlet slug for a story's source, without importing the full outlet registry.
 * Slugs are derived from the outlet name; the four names that appear twice in
 * the registry get their deterministic legacy-id suffix.
 */
export function outletPageSlug(sourceId?: string, sourceName?: string): string | null {
  return outletSlugForSource(sourceId, sourceName)
}

function storyIso(ts?: number): string {
  return new Date(ts || Date.now()).toISOString()
}

const CATEGORY_LABELS: Record<string, string> = {
  world: 'World',
  politics: 'Politics',
  business: 'Business',
  technology: 'Technology',
  science: 'Science',
  health: 'Health',
  sports: 'Sports',
}

/** Human label for the story's section, when the articles carry a category. */
function storyCategoryLabel(topic: Pick<TopicArticle, 'articles'>): string | null {
  for (const article of topic.articles || []) {
    const raw = typeof article?.category === 'string' ? article.category.trim().toLowerCase() : ''
    if (!raw || raw === 'top' || raw === 'relevant' || raw === 'mycountry' || raw === 'blindspots') {
      continue
    }
    return CATEGORY_LABELS[raw] || raw.charAt(0).toUpperCase() + raw.slice(1)
  }
  return null
}

/** Fallback meta/OG/JSON-LD description for stories without a useful summary. */
export function storyCoverageDescription(topic: Pick<TopicArticle, 'articles'>): string {
  const count = topic.articles?.length || 0
  return `How ${count > 0 ? plural(count, 'outlet') : 'multiple outlets'} across the political spectrum cover this story.`
}

export function buildStoryMetadata(
  id: string,
  topic: TopicArticle & { archivedAt?: number },
  storedSummary: string | null,
): Metadata {
  const canonical = storyCanonicalUrl(id)
  const candidateSummary = plainSummaryText(storedSummary || topic.summary || '')
  const description =
    (isUsefulSummary(candidateSummary) ? candidateSummary : '').slice(0, 200) ||
    storyCoverageDescription(topic)
  const composite = new URL(ogImageForTopic(id), SITE_URL).toString()
  const card = new URL(storyCardPath(id), SITE_URL).toString()
  const images: Array<{ url: string; width: number; height: number }> = [
    { url: card, width: 1200, height: 630 },
    { url: composite, width: 1200, height: 630 },
  ]
  const hero = heroImageForUrl(topic.imageUrl)
  if (hero) images.push({ url: hero, width: 1200, height: 675 })

  return {
    title: `${topic.title} — ${SITE_NAME}`,
    description,
    alternates: { canonical },
    openGraph: {
      title: topic.title,
      description,
      type: 'article',
      url: canonical,
      publishedTime: storyIso(topic.firstSeen || topic.latestSeen),
      modifiedTime: storyIso(topic.latestSeen || topic.firstSeen),
      siteName: SITE_NAME,
      images,
    },
    twitter: {
      card: 'summary_large_image',
      title: topic.title,
      description,
      images: images.map((i) => i.url),
    },
  }
}

export function buildNewsArticleJsonLd(
  id: string,
  topic: TopicArticle & { archivedAt?: number },
  storedSummary: string | null,
  allowedOutletSlugs?: ReadonlySet<string>,
): string {
  const canonical = storyCanonicalUrl(id)
  const image = [storyCardPath(id), ogImageForTopic(id), heroImageForUrl(topic.imageUrl)]
    .filter((u): u is string => Boolean(u))
    .map((u) => new URL(u, SITE_URL).toString())

  const mentions: Array<{ '@type': 'Organization'; name: string; url?: string }> = []
  const seen = new Set<string>()
  for (const article of topic.articles || []) {
    const name = (article.sourceName || '').trim()
    if (!name) continue
    const key = (article.sourceId || name).toLowerCase().trim()
    if (seen.has(key)) continue
    seen.add(key)
    const slug = outletPageSlug(article.sourceId, article.sourceName)
    const mention: { '@type': 'Organization'; name: string; url?: string } = {
      '@type': 'Organization',
      name,
    }
    if (slug && (!allowedOutletSlugs || allowedOutletSlugs.has(slug))) {
      mention.url = `${SITE_URL}/outlet/${slug}`
    }
    mentions.push(mention)
    if (mentions.length >= 12) break
  }

  const categoryLabel = storyCategoryLabel(topic)
  const about: Array<{ '@type': 'Thing'; name: string }> = []
  if (categoryLabel) about.push({ '@type': 'Thing', name: categoryLabel })
  if (topic.title) about.push({ '@type': 'Thing', name: topic.title })

  const ld: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: topic.title || 'Untitled story',
    description:
      plainSummaryText(storedSummary || topic.summary || '') || storyCoverageDescription(topic),
    image,
    url: canonical,
    datePublished: storyIso(topic.firstSeen || topic.latestSeen),
    dateModified: storyIso(topic.latestSeen || topic.firstSeen),
    author: {
      '@type': 'Organization',
      name: SITE_NAME,
      url: SITE_URL,
    },
    publisher: {
      '@type': 'NewsMediaOrganization',
      name: SITE_NAME,
      url: SITE_URL,
      logo: { '@type': 'ImageObject', url: SITE_LOGO_URL },
    },
    mainEntityOfPage: { '@type': 'WebPage', '@id': canonical },
    about,
    mentions,
    isBasedOn: (topic.articles || []).slice(0, 12).map((a) => a.link),
    isAccessibleForFree: true,
  }
  if (categoryLabel) ld.articleSection = categoryLabel
  // Escape "<" so the payload can never close its own <script> tag.
  return JSON.stringify(ld).replace(/</g, '\\u003c')
}
