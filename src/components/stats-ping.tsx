'use client'

/**
 * stats-ping.tsx — sends one visit ping to POST /api/stats per browser
 * per month so the first-party monthly visitor counter counts real people.
 *
 * No cookies and no identifiers are sent: the client only says "a page
 * loaded". The server turns the request into a salted one-way hash
 * (see src/lib/stats.ts) and dedups by IP + UA + month, so a monthly
 * localStorage marker is enough to avoid re-running the function on
 * every new tab or session. If storage is blocked we send anyway.
 */

import { useEffect, useRef } from 'react'

const PING_KEY_PREFIX = 'neutralwire:stats-pinged:'

function currentMonthKey(): string {
  const d = new Date()
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

export function StatsPing() {
  const done = useRef(false)

  useEffect(() => {
    if (done.current) return
    done.current = true
    try {
      const key = PING_KEY_PREFIX + currentMonthKey()
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, '1')
    } catch {
      // localStorage blocked — send anyway; the server dedups by hash.
    }
    try {
      fetch('/api/stats', {
        method: 'POST',
        cache: 'no-store',
        keepalive: true,
      }).catch(() => {})
    } catch {
      // The counter must never break the page.
    }
  }, [])

  return null
}
