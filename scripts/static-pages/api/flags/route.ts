import { NextResponse } from 'next/server'
import { readStaticFlags } from '@/lib/static-data'

export const dynamic = 'force-static'
export const revalidate = false

/** Static snapshot of the public feature flags (flags.json). */
export async function GET() {
  const flags = readStaticFlags()
  return NextResponse.json(
    {
      subtopicNav: flags.initialSubtopicNav,
      popupSystem: flags.popupSystem,
      notifLike: true,
      notifRaiseFix: flags.notifRaiseFix,
      smartPersonalization: flags.smartPersonalization,
      videoWatch: flags.videoWatch,
      videoPreview: flags.videoPreview,
      meshRelay: flags.meshRelay,
      userCron: flags.userCron,
    },
    { headers: { 'Cache-Control': 'public, max-age=300' } },
  )
}
