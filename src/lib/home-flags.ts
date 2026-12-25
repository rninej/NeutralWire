import { firebaseRead } from '@/lib/firebase-server'
import { normalizePopupMode, type PopupMode } from '@/lib/popup-mode'

/**
 * home-flags.ts — the server-side feature-flag readers shared by BOTH
 * home variants:
 *
 *   src/app/page.tsx    the dynamic '/' (force-dynamic — ?topic= OG
 *                      lookups + the per-user nw_nav cookie override)
 *   src/app/home/page.tsx  the ISR '/home' shell (Nov 17, 2026 CPU fix —
 *                      plain, query-less, cookie-less navigations to '/'
 *                      are rewritten there by middleware and served from
 *                      the ISR cache; see src/middleware.ts)
 *
 * Extracted verbatim from page.tsx when the ISR variant was added so the
 * two variants can NEVER drift: same flags, same defaults, same 5s
 * module-level memos (shared because this module is a singleton per
 * serverless instance — one Firebase read per flag per 5s per instance,
 * no matter which variant is rendering).
 *
 * ── STATIC / ISR SAFETY ──
 * `next build` prerenders the ISR /home shell and it regenerates every
 * 15 minutes. A `cache: 'no-store'` fetch during static generation or ISR
 * regeneration makes Next.js throw "Page changed from static to dynamic
 * at runtime" (the production /home error). The ISR /home therefore calls
 * `readHomeFlags({ revalidate: 900 })` so each flag is read through
 * firebaseRead's cacheable fetch (authenticated, still reads the real
 * Firebase values). The force-dynamic '/' deep-link handler calls
 * `readHomeFlags()` without options and keeps its live no-store reads.
 */

/**
 * One flag read. With `revalidate` set (the ISR /home shell) firebaseRead
 * uses a cacheable fetch so the route stays static/ISR — a no-store fetch
 * during ISR regeneration is what threw "Page changed from static to
 * dynamic at runtime /home". Without it (the force-dynamic '/' deep-link
 * handler) the read stays live, same as before.
 */
async function readFlag<T>(
  path: string,
  revalidate?: number,
): Promise<T | null> {
  try {
    return await firebaseRead<T>(
      path,
      revalidate !== undefined ? { revalidate } : undefined,
    )
  } catch {
    return null
  }
}

export type SubtopicNavMode =
  | 'cards' | 'classic' | 'tabs' | 'tiles' | 'sheet' | 'dock'
  | 'maxipills' | 'headerdock' | 'tabsarrow' | 'cardsarrow'

export const NAV_MODES: SubtopicNavMode[] = [
  'cards', 'classic', 'tabs', 'tiles', 'sheet', 'dock',
  'maxipills', 'headerdock', 'tabsarrow', 'cardsarrow',
]

// ── Server-rendered subtopic-nav flag ──────────────────────────────────
// The homepage category header has TEN selectable designs, switched for
// ALL users from /debug (stored in Firebase at featureFlags/subtopicNav).
// Server-side so the first paint already uses the right design (no flash)
// for both variants; the per-user nw_nav override is applied by the
// DYNAMIC variant only (the ISR shell renders the site-wide default).
let navFlagMemo: { value: SubtopicNavMode; ts: number } | null = null
const NAV_FLAG_TTL_MS = 5 * 1000

export async function getSubtopicNav(revalidate?: number): Promise<SubtopicNavMode> {
  if (navFlagMemo && Date.now() - navFlagMemo.ts < NAV_FLAG_TTL_MS) {
    return navFlagMemo.value
  }
  try {
    const stored = await readFlag<string>('featureFlags/subtopicNav', revalidate)
    const value = NAV_MODES.includes(stored as SubtopicNavMode)
      ? (stored as SubtopicNavMode)
      : 'cards'
    navFlagMemo = { value, ts: Date.now() }
    return value
  } catch {
    return 'cards'
  }
}

// ── Server-rendered popup-system flag ──────────────────────────────
let popupFlagMemo: { value: PopupMode; ts: number } | null = null
const POPUP_FLAG_TTL_MS = 5 * 1000

export async function getPopupSystem(revalidate?: number): Promise<PopupMode> {
  if (popupFlagMemo && Date.now() - popupFlagMemo.ts < POPUP_FLAG_TTL_MS) {
    return popupFlagMemo.value
  }
  try {
    const stored = await readFlag<string>('featureFlags/popupSystem', revalidate)
    const value = normalizePopupMode(stored)
    popupFlagMemo = { value, ts: Date.now() }
    return value
  } catch {
    return 'smart'
  }
}

// ── Server-rendered videoWatch flag (experimental Watch button) ──
let videoFlagMemo: { value: boolean; ts: number } | null = null
const VIDEO_FLAG_TTL_MS = 5 * 1000

export async function getVideoWatch(revalidate?: number): Promise<boolean> {
  if (videoFlagMemo && Date.now() - videoFlagMemo.ts < VIDEO_FLAG_TTL_MS) {
    return videoFlagMemo.value
  }
  try {
    const stored = await readFlag<boolean | string>('featureFlags/videoWatch', revalidate)
    const value = !(stored === false || stored === 'false')
    videoFlagMemo = { value, ts: Date.now() }
    return value
  } catch {
    return true
  }
}

// ── Server-rendered videoPreview flag (experimental top-story preview) ──
let videoPreviewFlagMemo: { value: boolean; ts: number } | null = null

export async function getVideoPreview(revalidate?: number): Promise<boolean> {
  if (videoPreviewFlagMemo && Date.now() - videoPreviewFlagMemo.ts < 5 * 1000) {
    return videoPreviewFlagMemo.value
  }
  try {
    const stored = await readFlag<boolean | string>('featureFlags/videoPreview', revalidate)
    const value = stored === true || stored === 'true'
    videoPreviewFlagMemo = { value, ts: Date.now() }
    return value
  } catch {
    return false
  }
}

// ── Server-rendered mesh flags (P2P relay + user-powered cron) ──
let meshRelayFlagMemo: { value: boolean; ts: number } | null = null
let userCronFlagMemo: { value: boolean; ts: number } | null = null

export async function getMeshRelay(revalidate?: number): Promise<boolean> {
  if (meshRelayFlagMemo && Date.now() - meshRelayFlagMemo.ts < 5 * 1000) {
    return meshRelayFlagMemo.value
  }
  try {
    const stored = await readFlag<boolean | string>('featureFlags/meshRelay', revalidate)
    const value = !(stored === false || stored === 'false')
    meshRelayFlagMemo = { value, ts: Date.now() }
    return value
  } catch {
    return true
  }
}

export async function getUserCron(revalidate?: number): Promise<boolean> {
  if (userCronFlagMemo && Date.now() - userCronFlagMemo.ts < 5 * 1000) {
    return userCronFlagMemo.value
  }
  try {
    const stored = await readFlag<boolean | string>('featureFlags/userCron', revalidate)
    const value = !(stored === false || stored === 'false')
    userCronFlagMemo = { value, ts: Date.now() }
    return value
  } catch {
    return true
  }
}

// ── Server-rendered notification raise-fix flag ──
let notifRaiseFixFlagMemo: { value: boolean; ts: number } | null = null

export async function getNotifRaiseFix(revalidate?: number): Promise<boolean> {
  if (notifRaiseFixFlagMemo && Date.now() - notifRaiseFixFlagMemo.ts < 5 * 1000) {
    return notifRaiseFixFlagMemo.value
  }
  try {
    const stored = await readFlag<boolean | string>('featureFlags/notifRaiseFix', revalidate)
    const value = !(stored === false || stored === 'false')
    notifRaiseFixFlagMemo = { value, ts: Date.now() }
    return value
  } catch {
    return true
  }
}

// ── Server-rendered Interest Engine v2 flag (smartPersonalization) ──
let smartPersonalizationFlagMemo: { value: boolean; ts: number } | null = null

export async function getSmartPersonalization(revalidate?: number): Promise<boolean> {
  if (smartPersonalizationFlagMemo && Date.now() - smartPersonalizationFlagMemo.ts < 5 * 1000) {
    return smartPersonalizationFlagMemo.value
  }
  try {
    const stored = await readFlag<boolean | string>('featureFlags/smartPersonalization', revalidate)
    const value = !(stored === false || stored === 'false')
    smartPersonalizationFlagMemo = { value, ts: Date.now() }
    return value
  } catch {
    return true
  }
}

/** One call: every flag the home shell needs, in one object. */
export async function readHomeFlags(opts?: { revalidate?: number }) {
  const r = opts?.revalidate
  const [
    initialSubtopicNav,
    popupSystem,
    videoWatch,
    videoPreview,
    meshRelay,
    userCron,
    notifRaiseFix,
    smartPersonalization,
  ] = await Promise.all([
    getSubtopicNav(r),
    getPopupSystem(r),
    getVideoWatch(r),
    getVideoPreview(r),
    getMeshRelay(r),
    getUserCron(r),
    getNotifRaiseFix(r),
    getSmartPersonalization(r),
  ])
  return {
    initialSubtopicNav,
    popupSystem,
    videoWatch,
    videoPreview,
    meshRelay,
    userCron,
    notifRaiseFix,
    smartPersonalization,
  }
}
