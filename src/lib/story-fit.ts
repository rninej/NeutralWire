import {
  analyzeHeadline as coreAnalyzeHeadline,
  checkHeadlineFit as coreCheckHeadlineFit,
  filterArticlesByFit as coreFilterArticlesByFit,
  normalizeTitleKey as coreNormalizeTitleKey,
  FIT_THRESHOLDS,
} from './story-fit.mjs'

export interface HeadlineFit {
  ok: boolean
  reason: string
  jaccard: number
  sharedContent: string[]
  sharedWeak: string[]
  sharedEntities: string[]
  sharedWeakEntities: string[]
  sharedNumbers: string[]
  numberConflict: boolean
}

export interface FitArticle {
  title?: string
  sourceId?: string
  sourceName?: string
  link?: string
  leaning?: string
}

export interface RejectedHeadline<T extends FitArticle = FitArticle> {
  article: T
  reason: string
  fit: HeadlineFit
}

export function normalizeTitleKey(title: string): string {
  return coreNormalizeTitleKey(title) as string
}

export function analyzeHeadline(title: string): {
  tokens: Set<string>
  numbers: Set<string>
  entities: Set<string>
} {
  return coreAnalyzeHeadline(title) as {
    tokens: Set<string>
    numbers: Set<string>
    entities: Set<string>
  }
}

export function checkHeadlineFit(topicTitle: string, headline: string): HeadlineFit {
  return coreCheckHeadlineFit(topicTitle, headline) as HeadlineFit
}

export function filterArticlesByFit<T extends FitArticle>(
  topicTitle: string,
  articles: T[],
): { articles: T[]; rejected: RejectedHeadline<T>[] } {
  return coreFilterArticlesByFit(topicTitle, articles) as {
    articles: T[]
    rejected: RejectedHeadline<T>[]
  }
}

export { FIT_THRESHOLDS }
