/**
 * schema.org Dataset metadata for the /data page.
 * Pure helpers so the page build and unit tests use the same output.
 */

export const OPEN_DATA_PAGE_URL = 'https://neutralwire.org/data'
export const OPEN_DATA_DOWNLOAD_URL = 'https://neutralwire.org/data/open-data.json'
export const OPEN_DATA_HUGGING_FACE_URL =
  'https://huggingface.co/datasets/neutralwire/neutralwire-open-data'
export const OPEN_DATA_LICENSE_URL = 'https://creativecommons.org/licenses/by/4.0/'
export const OPEN_DATA_DOI = '10.5281/zenodo.25737933'
export const OPEN_DATA_DOI_URL = 'https://doi.org/10.5281/zenodo.25737933'
export const OPEN_DATA_ZENODO_URL = 'https://zenodo.org/records/25737933'

export interface OpenDataSource {
  outletCount?: unknown
  storyCount?: unknown
  outlets?: unknown
  stories?: unknown
}

function countOf(list: unknown, fallback: unknown): number | null {
  const value = Array.isArray(list) ? list.length : fallback
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
}

function temporalCoverage(stories: unknown): string | undefined {
  if (!Array.isArray(stories)) return undefined
  let oldest = Infinity
  let newest = -Infinity
  for (const story of stories) {
    const seen = story && typeof story === 'object' ? (story as { latestSeen?: unknown }).latestSeen : null
    if (typeof seen !== 'number' || !Number.isFinite(seen) || seen <= 0) continue
    if (seen < oldest) oldest = seen
    if (seen > newest) newest = seen
  }
  if (!Number.isFinite(oldest) || !Number.isFinite(newest)) return undefined
  const start = new Date(oldest)
  const end = new Date(newest)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return undefined
  return `${start.toISOString().slice(0, 10)}/${end.toISOString().slice(0, 10)}`
}

export function buildOpenDataJsonLd(data: OpenDataSource | null | undefined): Record<string, unknown> | null {
  if (!data || typeof data !== 'object') return null
  const outletCount = countOf(data.outlets, data.outletCount)
  const storyCount = countOf(data.stories, data.storyCount)
  if (outletCount === null || storyCount === null) return null

  const organization = {
    '@type': 'Organization',
    name: 'NeutralWire',
    url: 'https://neutralwire.org',
  }

  const ld: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: 'NeutralWire open data',
    description: `Media-bias ratings for ${outletCount} news outlets and ${storyCount} recent stories, with links to each publisher.`,
    url: OPEN_DATA_PAGE_URL,
    identifier: {
      '@type': 'PropertyValue',
      propertyID: 'DOI',
      value: OPEN_DATA_DOI,
    },
    sameAs: [OPEN_DATA_HUGGING_FACE_URL, OPEN_DATA_ZENODO_URL],
    license: OPEN_DATA_LICENSE_URL,
    creator: organization,
    publisher: organization,
    isAccessibleForFree: true,
    distribution: [
      {
        '@type': 'DataDownload',
        contentUrl: OPEN_DATA_DOWNLOAD_URL,
        encodingFormat: 'application/json',
      },
    ],
  }

  const coverage = temporalCoverage(data.stories)
  if (coverage) ld.temporalCoverage = coverage

  return ld
}

export function serializeOpenDataJsonLd(data: OpenDataSource | null | undefined): string | null {
  const ld = buildOpenDataJsonLd(data)
  if (!ld) return null
  // Escape "<" so the payload can never close its own <script> tag.
  return JSON.stringify(ld).replace(/</g, '\\u003c')
}
