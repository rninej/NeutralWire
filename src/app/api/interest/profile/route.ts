import { trackRequest } from '@/lib/usage-meter'
import { NextRequest, NextResponse } from 'next/server'
import { readMergedProfile } from '@/lib/interest-engine'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const revalidate = 0

/**
 * GET /api/interest/profile?deviceId=…&acct=…
 *
 * Tiny read-only endpoint for client-side personalisation (Dec 26, 2026
 * CPU fix). /api/news now always serves the shared public CDN-cached
 * payload; the browser reads this visitor's learned interest profile here
 * and re-ranks the feed locally with lib/interest-score.ts.
 *
 * Private to the browser (never CDN-cached): 5-minute browser cache.
 */
async function GET$(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const deviceId = (sp.get('deviceId') || '').trim().slice(0, 64)
  const accountId = (sp.get('acct') || '').trim().slice(0, 64)
  if (!deviceId && !accountId) {
    return NextResponse.json(
      { profile: null },
      { headers: { 'Cache-Control': 'private, max-age=300' } },
    )
  }
  const profile = await readMergedProfile(deviceId || null, accountId || null)
  return NextResponse.json(
    { profile },
    { headers: { 'Cache-Control': 'private, max-age=300' } },
  )
}

export const GET = trackRequest('api/interest/profile', GET$)
