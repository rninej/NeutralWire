'use client'

/**
 * subscription-client.tsx — client-side account state.
 *
 * Everything on NeutralWire is free. This provider only tracks whether the
 * visitor is signed in so account surfaces can show their email. The route
 * and event names are kept stable for existing components.
 */

import * as React from 'react'
import { setAccountIdLocal } from './user-interests'

export interface Entitlements {
  customSubtopics: boolean
  archiveSearchOld: boolean
  emailDigest: boolean
  gradientThemes: boolean
  personalFlags: boolean
  apiAccess: boolean
  articleExport: boolean
}

export interface SubscriptionState {
  loading: boolean
  account: { email: string } | null
  loggedIn: boolean
  accountId: string | null
  entitlements: Entitlements
}

const ALL_ENTITLEMENTS: Entitlements = {
  customSubtopics: true,
  archiveSearchOld: true,
  emailDigest: true,
  gradientThemes: true,
  personalFlags: true,
  apiAccess: true,
  articleExport: true,
}

const DEFAULT_STATE: SubscriptionState = {
  loading: true,
  account: null,
  loggedIn: false,
  accountId: null,
  entitlements: ALL_ENTITLEMENTS,
}

// ── Device id (mirrors referral.ts — same localStorage key) ──
export function getClientDeviceId(): string {
  if (typeof window === 'undefined') return ''
  try {
    const id = localStorage.getItem('neutralwire:device-id')
    return id || ''
  } catch {
    return ''
  }
}

/** Fired after login/logout so every consumer re-reads state. */
export const SUBSCRIPTION_CHANGED_EVENT = 'neutralwire:subscription-changed'

// ── Context ──
interface SubscriptionContextValue extends SubscriptionState {
  refresh: () => Promise<void>
  ensureLoaded: () => Promise<void>
}

const SubscriptionContext = React.createContext<SubscriptionContextValue>({
  ...DEFAULT_STATE,
  refresh: async () => {},
  ensureLoaded: async () => {},
})

export function SubscriptionProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<SubscriptionState>(DEFAULT_STATE)
  const loadedRef = React.useRef(false)
  const inFlightRef = React.useRef<Promise<void> | null>(null)

  const refresh = React.useCallback(async () => {
    try {
      const deviceId = getClientDeviceId()
      const url = `/api/subscription/me${deviceId ? `?deviceId=${encodeURIComponent(deviceId)}` : ''}`
      const res = await fetch(url, { cache: 'no-store' })
      if (!res.ok) throw new Error('failed')
      const data = (await res.json()) as {
        account?: { email: string } | null
        loggedIn?: boolean
        accountId?: string | null
      }
      setState({
        loading: false,
        account: data.account || null,
        loggedIn: Boolean(data.loggedIn),
        accountId: data.accountId || null,
        entitlements: ALL_ENTITLEMENTS,
      })
      setAccountIdLocal(data.accountId || null)
      loadedRef.current = true
    } catch {
      setState((prev) => ({ ...prev, loading: false }))
    }
  }, [])

  // Load account state only when a consumer (the Account page) mounts.
  // Home-page visitors who never open it make zero /api/subscription/me
  // requests. Concurrent callers share one in-flight request.
  const ensureLoaded = React.useCallback(async () => {
    if (loadedRef.current) return
    if (!inFlightRef.current) {
      inFlightRef.current = refresh().finally(() => {
        inFlightRef.current = null
      })
    }
    await inFlightRef.current
  }, [refresh])

  React.useEffect(() => {
    const onChanged = () => void refresh()
    window.addEventListener(SUBSCRIPTION_CHANGED_EVENT, onChanged)
    return () => window.removeEventListener(SUBSCRIPTION_CHANGED_EVENT, onChanged)
  }, [refresh])

  return (
    <SubscriptionContext.Provider value={{ ...state, refresh, ensureLoaded }}>
      {children}
    </SubscriptionContext.Provider>
  )
}

export function useSubscription(): SubscriptionContextValue {
  const ctx = React.useContext(SubscriptionContext)
  const ensureLoaded = ctx.ensureLoaded
  React.useEffect(() => {
    void ensureLoaded()
  }, [ensureLoaded])
  return ctx
}

/** Every feature is free for every visitor. */
export function useFeatureUnlocked(): boolean {
  return true
}
