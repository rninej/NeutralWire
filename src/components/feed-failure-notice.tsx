'use client'

import * as React from 'react'

const FEED_JSON_PATTERN = /\/data\/news\/[^/?#]+\.json(?:[?#]|$)/

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.toString()
  return input.url
}

/**
 * Shows one short plain note when any home category JSON file fails to load.
 * The note is non-fatal: the top stories and the rest of the page stay up.
 */
export function FeedFailureNotice() {
  const [failed, setFailed] = React.useState(false)

  React.useEffect(() => {
    const originalFetch = window.fetch
    const wrappedFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const isFeedJson = FEED_JSON_PATTERN.test(requestUrl(input))
      try {
        const res = await originalFetch.call(window, input, init)
        if (isFeedJson && !res.ok) setFailed(true)
        return res
      } catch (error) {
        if (isFeedJson) setFailed(true)
        throw error
      }
    }
    window.fetch = wrappedFetch as typeof window.fetch
    return () => {
      if (window.fetch === wrappedFetch) window.fetch = originalFetch
    }
  }, [])

  if (!failed) return null

  return (
    <div role="status" data-feed-failure-note className="mx-auto max-w-[1440px] px-4 pt-4 lg:px-6">
      <p className="rounded-md border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
        Some news could not load. Showing the stories that are available.
      </p>
    </div>
  )
}
