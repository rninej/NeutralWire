/*
 * NeutralWire extension — shared core.
 *
 * A classic script (no modules, no build step) so the same file runs in a
 * Chrome/Edge service worker, a Firefox event page, the popup and options.
 * It exposes one global: NW.
 *
 * It reads only the static snapshot files the site already publishes:
 *   https://neutralwire.org/data/manifest.json
 *   https://neutralwire.org/data/news/<room>.json
 * No API route, no server function, no other host. The snapshot is stored in
 * browser.storage.local and downloaded at most once every 24 hours.
 */
(function (root) {
  'use strict'

  const api = root.browser ?? root.chrome
  const SITE = 'https://neutralwire.org'
  const DATA_BASE = SITE + '/data/'
  const DAY_MS = 24 * 60 * 60 * 1000
  const RETRY_MS = 10 * 60 * 1000 // retry sooner only when there is no snapshot yet
  const SNAPSHOT_KEY = 'nwSnapshot'
  const ATTEMPT_KEY = 'nwSnapshotAttemptAt'
  const CONCURRENCY = 6
  const TITLE_THRESHOLD = 0.72

  // ── Links and titles ──────────────────────────────────────────────────────

  /** Same normalisation the site's static export uses for article links. */
  function normLink(url) {
    if (!url || typeof url !== 'string') return ''
    let u = url.trim().replace(/&amp;/gi, '&')
    u = u.replace(/^https?:\/\//i, '').replace(/^www\./i, '')
    u = u.split('#')[0].split('?')[0].replace(/\/+$/, '')
    return u.toLowerCase()
  }

  /** Lower-case word set of a headline. */
  function titleTokens(text) {
    const set = new Set()
    const words = String(text || '')
      .toLowerCase()
      .replace(/&amp;/g, ' and ')
      .split(/[^\p{L}\p{N}]+/u)
    for (const word of words) if (word) set.add(word)
    return set
  }

  /** Dice similarity of two token sets, 0..1. */
  function similarity(a, b) {
    if (!a.size || !b.size) return 0
    let shared = 0
    for (const token of a) if (b.has(token)) shared++
    return (2 * shared) / (a.size + b.size)
  }

  function storyUrl(id) {
    return SITE + '/story/' + encodeURIComponent(id)
  }

  function searchUrl(title) {
    return SITE + '/search?q=' + encodeURIComponent(String(title || '').trim())
  }

  // ── Matching ──────────────────────────────────────────────────────────────

  // Indexes are rebuilt only when the snapshot object changes.
  const indexCache = new WeakMap()

  function getIndex(snapshot) {
    let index = indexCache.get(snapshot)
    if (index) return index
    const byLink = new Map()
    const entries = []
    for (const topic of snapshot.topics || []) {
      entries.push({ tokens: titleTokens(topic.title), topic })
      for (const article of topic.articles || []) {
        const link = normLink(article.link)
        if (link && !byLink.has(link)) byLink.set(link, topic)
        entries.push({ tokens: titleTokens(article.title), topic })
      }
    }
    index = { byLink, entries }
    indexCache.set(snapshot, index)
    return index
  }

  /**
   * Find the snapshot story for a page.
   * 1. Exact article URL match (normalised, query and hash removed).
   * 2. Close title match: best Dice similarity between the page title and any
   *    outlet headline or story title in the snapshot.
   * Returns { topic, via } or null.
   */
  function findStory(snapshot, page) {
    if (!snapshot || !page) return null
    const { byLink, entries } = getIndex(snapshot)

    const direct = byLink.get(normLink(page.url))
    if (direct) return { topic: direct, via: 'url' }

    const tokens = titleTokens(page.title)
    if (tokens.size < 3) return null

    let best = null
    let bestScore = 0
    for (const entry of entries) {
      const score = similarity(tokens, entry.tokens)
      if (
        score > bestScore ||
        (score === bestScore && best && (entry.topic.coverage || 0) > (best.topic.coverage || 0))
      ) {
        best = entry
        bestScore = score
      }
    }
    if (best && bestScore >= TITLE_THRESHOLD) {
      return { topic: best.topic, via: 'title', score: bestScore }
    }
    return null
  }

  // ── Snapshot download ─────────────────────────────────────────────────────

  async function fetchJson(path) {
    const res = await fetch(DATA_BASE + path, { cache: 'no-store', credentials: 'omit' })
    if (!res.ok) throw new Error(path + ' → HTTP ' + res.status)
    return res.json()
  }

  function countLeans(articles) {
    const counts = { left: 0, center: 0, right: 0 }
    for (const article of articles) {
      if (article.leaning === 'left') counts.left++
      else if (article.leaning === 'right') counts.right++
      else counts.center++
    }
    return counts
  }

  /** Merge the room files into one compact list of stories (deduped). */
  function mergeRooms(rooms) {
    const byId = new Map()
    for (const room of rooms) {
      for (const topic of (room && room.topics) || []) {
        if (!topic || !topic.topicId) continue
        let story = byId.get(topic.topicId)
        if (!story) {
          story = {
            id: topic.topicId,
            title: topic.title || '',
            summary: topic.summary || '',
            latestSeen: topic.latestSeen || 0,
            articles: [],
            links: new Set(),
            sourceTitles: new Set(),
          }
          byId.set(topic.topicId, story)
        }
        if ((topic.latestSeen || 0) > story.latestSeen) story.latestSeen = topic.latestSeen || 0
        if (!story.summary && topic.summary) story.summary = topic.summary
        for (const article of topic.articles || []) {
          if (!article) continue
          const link = normLink(article.link)
          const key =
            (article.sourceName || article.sourceId || '').toLowerCase() +
            '|' +
            (article.title || '').toLowerCase().replace(/\s+/g, ' ').trim()
          if ((link && story.links.has(link)) || story.sourceTitles.has(key)) continue
          if (link) story.links.add(link)
          story.sourceTitles.add(key)
          story.articles.push({
            link: article.link || '',
            title: article.title || '',
            source: article.sourceName || article.sourceId || '',
            leaning: article.leaning || 'center',
          })
        }
      }
    }

    const topics = []
    for (const story of byId.values()) {
      const counts = countLeans(story.articles)
      topics.push({
        id: story.id,
        title: story.title,
        summary: story.summary,
        latestSeen: story.latestSeen,
        coverage: story.articles.length,
        left: counts.left,
        center: counts.center,
        right: counts.right,
        articles: story.articles,
      })
    }
    return topics
  }

  async function downloadSnapshot() {
    const manifest = await fetchJson('manifest.json')
    const roomKeys = Array.isArray(manifest.roomKeys) ? manifest.roomKeys.slice() : []
    if (!roomKeys.length) throw new Error('Snapshot manifest has no rooms')

    const payloads = new Array(roomKeys.length)
    let next = 0
    let failed = 0
    async function worker() {
      while (next < roomKeys.length) {
        const i = next++
        try {
          payloads[i] = await fetchJson('news/' + encodeURIComponent(roomKeys[i]) + '.json')
        } catch (err) {
          failed++
        }
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, roomKeys.length) }, () => worker())
    )
    if (failed > roomKeys.length / 2) throw new Error('Snapshot download failed')

    return {
      updatedAt: manifest.updatedAt || null,
      fetchedAt: Date.now(),
      topics: mergeRooms(payloads.filter(Boolean)),
    }
  }

  // ── Snapshot storage ──────────────────────────────────────────────────────

  async function readSnapshot() {
    const stored = await api.storage.local.get(SNAPSHOT_KEY)
    return stored[SNAPSHOT_KEY] || null
  }

  async function getState() {
    const stored = await api.storage.local.get([SNAPSHOT_KEY, ATTEMPT_KEY])
    const snapshot = stored[SNAPSHOT_KEY] || null
    const lastAttempt = Number(stored[ATTEMPT_KEY]) || 0
    const wait = snapshot ? DAY_MS : RETRY_MS
    return { snapshot, lastAttempt, fresh: Date.now() - lastAttempt < wait }
  }

  let inflight = null

  /**
   * Return today's snapshot: the cached copy when it is fresh, otherwise a
   * fresh download; on failure, the cached copy (offline use) or null.
   */
  function ensureSnapshot() {
    if (inflight) return inflight
    inflight = (async () => {
      const state = await getState()
      if (state.fresh) return state.snapshot
      if (!state.snapshot && state.lastAttempt && Date.now() - state.lastAttempt < RETRY_MS) {
        return null // a first download just failed; do not retry in a tight loop
      }

      // Claim this attempt so the popup and the background never both download.
      const claim = Date.now()
      await api.storage.local.set({ [ATTEMPT_KEY]: claim })
      const stored = await api.storage.local.get(ATTEMPT_KEY)
      if (Number(stored[ATTEMPT_KEY]) !== claim) return state.snapshot

      try {
        const fresh = await downloadSnapshot()
        await api.storage.local.set({ [SNAPSHOT_KEY]: fresh })
        return fresh
      } catch (err) {
        return state.snapshot
      }
    })()
    const done = () => {
      inflight = null
    }
    inflight.then(done, done)
    return inflight
  }

  root.NW = {
    SITE,
    DAY_MS,
    normLink,
    findStory,
    storyUrl,
    searchUrl,
    readSnapshot,
    getState,
    ensureSnapshot,
  }
})(typeof globalThis !== 'undefined' ? globalThis : self)
