'use client'

import * as React from 'react'

interface FeedErrorBoundaryState {
  hasError: boolean
}

/**
 * Keeps a home feed render error inside the feed area. The top-stories block
 * and footer are siblings outside this boundary, so the page never turns into
 * the global "Something went wrong" error page.
 */
export class FeedErrorBoundary extends React.Component<
  { children: React.ReactNode },
  FeedErrorBoundaryState
> {
  state: FeedErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): FeedErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: unknown) {
    console.error('[home-feed] feed render failed', error)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div role="status" data-feed-error-note className="mx-auto max-w-[1440px] px-4 pt-6 lg:px-6">
          <p className="rounded-md border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
            Some news could not load right now. Showing the top stories below.
          </p>
        </div>
      )
    }
    return this.props.children
  }
}
