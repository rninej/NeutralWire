import { NextRequest, NextResponse } from 'next/server'
import { getStats, recordVisit } from '@/lib/stats'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const revalidate = 0
export const maxDuration = 10

/**
 * GET /api/stats
 *   Returns the current month's unique visitors and the all-time total.
 *   Does not record a visit.
 *
 * POST /api/stats
 *   Records this visitor once for the current month (cookie-free hash of
 *   IP + User-Agent + month, salted on the server), then returns the same
 *   shape as GET.
 *
 * No personal data is stored. See src/lib/stats.ts.
 */

const NO_STORE = { 'Cache-Control': 'no-store' }
// Public aggregate numbers (no per-visitor data). The CDN can serve GET
// for 24 hours (Dec 26 CPU diet), so read-only consumers do not invoke the function.
const PUBLIC_CACHE = {
  'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
}

export async function GET() {
  const stats = await getStats()
  return NextResponse.json(stats, { headers: PUBLIC_CACHE })
}

export async function POST(req: NextRequest) {
  const stats = await recordVisit(req)
  return NextResponse.json(stats, { headers: NO_STORE })
}
