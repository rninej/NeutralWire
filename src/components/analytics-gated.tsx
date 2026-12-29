'use client'

/**
 * analytics-gated.tsx — Vercel Web Analytics, cookie-consent gated, plus
 * the cookieless GoatCounter page-view script.
 *
 * Vercel Analytics is aggregate/anonymized, but it's still a
 * "non-necessary" data flow: when the visitor chose "Reject
 * non-necessary" on the cookie banner, every event is dropped here
 * (beforeSend → null). Events also stay dropped until an explicit
 * "Accept all" — a first visit is never counted behind the user's back.
 *
 * Client component on purpose: `beforeSend` is a runtime function, which
 * can't be passed from a server layout into a client component — this
 * wrapper keeps the root layout a server component.
 *
 * The static GitHub Pages export sets NEXT_PUBLIC_STATIC_HOST=1; it has
 * no Vercel and no server functions, so no Vercel analytics script is
 * rendered. GoatCounter is loaded only when NEXT_PUBLIC_GOATCOUNTER_CODE
 * is set; it uses no cookies and stores no personal data.
 */

import { useEffect } from 'react'
import { Analytics } from '@vercel/analytics/react'
import { goatCounterCode, isGoatCounterExcludedPath } from '@/lib/goatcounter'

export function GatedAnalytics() {
  useEffect(() => {
    const code = goatCounterCode()
    if (!code) return
    if (isGoatCounterExcludedPath(window.location.pathname)) return
    if (document.querySelector('script[data-goatcounter]')) return
    const script = document.createElement('script')
    script.async = true
    script.src = 'https://gc.zgo.at/count.js'
    script.setAttribute('data-goatcounter', `https://${code}.goatcounter.com/count`)
    document.head.appendChild(script)
  }, [])

  if (process.env.NEXT_PUBLIC_STATIC_HOST === '1') return null
  return (
    <Analytics
      beforeSend={(event) => {
        try {
          const raw = localStorage.getItem('neutralwire:cookies-choice')
          // Only send when the visitor explicitly accepted. No choice yet
          // (banner up) or rejected → drop the event.
          if (!raw || !raw.includes('"accepted"')) return null
        } catch {
          // localStorage blocked — be conservative and drop.
          return null
        }
        return event
      }}
    />
  )
}
