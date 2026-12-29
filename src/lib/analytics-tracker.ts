'use client'

/**
 * Legacy page-view tracker. Counting is done by GoatCounter now.
 * Keep this function as a no-op so old callers never post to
 * /api/analytics/track on the static site.
 */
export function trackPageView(_deviceId: string): void {}
