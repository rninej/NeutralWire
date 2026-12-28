/*
 * NeutralWire extension — background.
 *
 * Chrome/Edge run this as a service worker, Firefox as an event page.
 * The manifest lists lib/core.js before this file for Firefox; Chrome loads
 * it here with importScripts. The job: keep a cached snapshot, refresh it at
 * most once a day, and paint the toolbar badge for the current tab's story.
 */
'use strict'

if (typeof importScripts === 'function') importScripts('lib/core.js')

const api = globalThis.browser ?? globalThis.chrome
const NW = globalThis.NW
const BADGE_TEXT = '●'
const BADGE_COLOR = '#16a34a'

let snapshot = null // in-memory copy, so badge updates do not re-read storage
let ensuring = null

function isWebUrl(url) {
  return /^https?:\/\//i.test(url || '')
}

async function getShowBadge() {
  try {
    const stored = await api.storage.sync.get({ showBadge: true })
    return stored.showBadge !== false
  } catch (err) {
    return true
  }
}

function ensureSnapshot() {
  if (snapshot && Date.now() - snapshot.fetchedAt < NW.DAY_MS) return Promise.resolve(snapshot)
  if (!ensuring) {
    ensuring = NW.ensureSnapshot()
      .then((next) => {
        if (next) snapshot = next
        return snapshot
      })
      .catch(() => snapshot)
    const done = () => {
      ensuring = null
    }
    ensuring.then(done, done)
  }
  return ensuring
}

async function paintBadge(tab) {
  if (!tab || tab.id == null) return
  try {
    if (!isWebUrl(tab.url) || !(await getShowBadge())) {
      await api.action.setBadgeText({ tabId: tab.id, text: '' })
      return
    }
    if (!snapshot) snapshot = await NW.readSnapshot()
    const hit = snapshot ? NW.findStory(snapshot, { url: tab.url, title: tab.title || '' }) : null
    if (hit) {
      await api.action.setBadgeBackgroundColor({ tabId: tab.id, color: BADGE_COLOR })
      await api.action.setBadgeText({ tabId: tab.id, text: BADGE_TEXT })
    } else {
      await api.action.setBadgeText({ tabId: tab.id, text: '' })
    }
  } catch (err) {
    // The tab may have closed while we were working.
  }
}

async function paintAllBadges() {
  try {
    const tabs = await api.tabs.query({})
    for (const tab of tabs) await paintBadge(tab)
  } catch (err) {
    // No window open (for example on browser start); nothing to paint.
  }
}

api.runtime.onInstalled.addListener(() => {
  ensureSnapshot().then(paintAllBadges)
})

api.runtime.onStartup.addListener(() => {
  ensureSnapshot().then(paintAllBadges)
})

api.tabs.onActivated.addListener(({ tabId }) => {
  api.tabs
    .get(tabId)
    .then(paintBadge)
    .catch(() => {})
  ensureSnapshot()
})

api.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url || changeInfo.title || changeInfo.status === 'complete') {
    paintBadge(tab)
  }
})

api.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.nwSnapshot) {
    snapshot = changes.nwSnapshot.newValue || null
    paintAllBadges()
  }
  if (changes.showBadge) paintAllBadges()
})

api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message && message.type === 'nw-ensure-snapshot') {
    ensureSnapshot().then(
      (snap) => sendResponse({ ok: Boolean(snap) }),
      () => sendResponse({ ok: false })
    )
    return true
  }
  return false
})
