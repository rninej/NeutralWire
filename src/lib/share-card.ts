/**
 * share-card.ts — typed API for the pure share-card helpers.
 * The implementation lives in share-card-core.mjs so the Node build script
 * can import it directly. Kept free of Next/Firebase imports.
 */

import {
  cardHeadline as coreCardHeadline,
  storyCardPath as coreStoryCardPath,
  outletNames as coreOutletNames,
  sourcesLine as coreSourcesLine,
  partitionOutlets as corePartitionOutlets,
  cardContent as coreCardContent,
} from './share-card-core.mjs'

export interface OutletSide {
  names: string[]
  count: number
}

export interface CardSides {
  left: OutletSide
  center: OutletSide
  right: OutletSide
}

export interface CardContent {
  headline: string
  sides: CardSides
  total: number
}

export function cardHeadline(title: string, max = 110): string {
  return coreCardHeadline(title, max) as string
}

export function storyCardPath(id: string): string {
  return coreStoryCardPath(id) as string
}

export function outletNames(
  articles: Array<{ sourceName?: string }> | null | undefined,
  max = 4,
): string[] {
  return coreOutletNames(articles, max) as string[]
}

export function sourcesLine(
  articles: Array<{ sourceName?: string }> | null | undefined,
  max = 3,
): string {
  return coreSourcesLine(articles, max) as string
}

export function partitionOutlets(
  articles: Array<{ sourceName?: string; leaning?: string }> | null | undefined,
  maxPerSide = 4,
): CardSides {
  return corePartitionOutlets(articles, maxPerSide) as CardSides
}

export function cardContent(
  story: unknown,
  opts?: { maxPerSide?: number; maxHeadline?: number },
): CardContent {
  return coreCardContent(story, opts) as CardContent
}
