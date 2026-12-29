import type { Metadata } from 'next'
import Link from '@/components/no-prefetch-link'
import { ArrowLeft } from 'lucide-react'
import { EmbedTool, type EmbedSuggestion } from '@/components/embed-tool'
import { readStaticManifest, readStaticStory } from '@/lib/static-data'
import { selectEmbedStoryIds } from '@/lib/embed'

export const dynamic = 'force-static'
export const revalidate = false

export const metadata: Metadata = {
  title: 'Embed a story — NeutralWire',
  description:
    'Put the left, centre and right coverage of one NeutralWire story on your own site with one iframe snippet. Free to use, keep the attribution link, no tracking.',
  robots: { index: false, follow: false },
}

const SUGGESTION_LIMIT = 12

function recentSuggestions(): EmbedSuggestion[] {
  const ids = selectEmbedStoryIds(readStaticManifest().storyIds || []).slice(
    0,
    SUGGESTION_LIMIT,
  )
  const out: EmbedSuggestion[] = []
  for (const id of ids) {
    const story = readStaticStory(id)
    const title = story?.topic?.title?.trim()
    if (title) out.push({ id, title })
  }
  return out
}

export default function EmbedPage() {
  const suggestions = recentSuggestions()
  return (
    <div className="mx-auto min-h-screen max-w-3xl px-4 py-10 lg:px-6">
      <Link
        href="/"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to the stories
      </Link>

      <h1 className="mb-3 text-2xl font-bold tracking-tight">Embed a story</h1>
      <p className="mb-6 text-sm leading-relaxed text-muted-foreground">
        Show the left, centre and right outlet headlines for one story on your
        own site with a single iframe. Pick a recent story or paste a
        neutralwire.org story link or id.
      </p>

      <EmbedTool suggestions={suggestions} />

      <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
        Free to use. Keep the attribution link. No tracking.
      </p>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        Need examples or a snippet builder for a story URL? Read the{' '}
        <Link href="/embed/docs" className="underline">
          embed docs for publishers
        </Link>
        .
      </p>
    </div>
  )
}
