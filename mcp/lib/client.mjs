/**
 * client.mjs — reads NeutralWire's static JSON over HTTPS.
 * No dependencies, no API key, no tracking.
 */

export const DEFAULT_BASE_URL = 'https://neutralwire.org'
export const DEFAULT_TIMEOUT_MS = 15_000
export const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000

export class NeutralWireError extends Error {
  constructor(message, code = 'network', status = 0) {
    super(message)
    this.name = 'NeutralWireError'
    this.code = code
    this.status = status
  }
}

/**
 * Create a small cached JSON client for the NeutralWire static files.
 * @param {{
 *   baseUrl?: string,
 *   fetchImpl?: typeof fetch,
 *   timeoutMs?: number,
 *   cacheTtlMs?: number,
 *   now?: () => number
 * }} [options]
 */
export function createClient({
  baseUrl = process.env.NEUTRALWIRE_BASE_URL || DEFAULT_BASE_URL,
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  cacheTtlMs = DEFAULT_CACHE_TTL_MS,
  now = Date.now,
} = {}) {
  const root = String(baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '')
  const cache = new Map()

  async function getJson(path, { allow404 = false } = {}) {
    const hit = cache.get(path)
    if (hit && hit.expires > now()) return hit.value
    if (typeof fetchImpl !== 'function') {
      throw new NeutralWireError(
        'No fetch function is available. Use Node.js 18 or later.',
        'network',
      )
    }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let res
    try {
      res = await fetchImpl(`${root}${path}`, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'neutralwire-mcp/0.1.0',
        },
      })
    } catch (err) {
      const reason =
        err?.name === 'AbortError'
          ? `timed out after ${Math.round(timeoutMs / 1000)}s`
          : err?.message || 'network error'
      throw new NeutralWireError(
        `Could not reach ${root}${path} (${reason}). Check the network connection and try again.`,
        'network',
      )
    } finally {
      clearTimeout(timer)
    }
    if (res.status === 404 && allow404) return null
    if (!res.ok) {
      throw new NeutralWireError(
        `NeutralWire returned HTTP ${res.status} for ${root}${path}. Try again later.`,
        'http',
        res.status,
      )
    }
    let value
    try {
      value = await res.json()
    } catch {
      throw new NeutralWireError(
        `NeutralWire returned invalid JSON for ${root}${path}.`,
        'parse',
      )
    }
    cache.set(path, { value, expires: now() + cacheTtlMs })
    return value
  }

  return {
    baseUrl: root,
    getOpenData: () => getJson('/data/open-data.json'),
    getStory: (id) =>
      getJson(`/data/stories/${encodeURIComponent(id)}.json`, { allow404: true }),
    getOutletSlugs: async () => {
      try {
        return await getJson('/data/outlet-slugs.json')
      } catch {
        return null
      }
    },
  }
}
