import type { Metadata } from 'next'
import Link from '@/components/no-prefetch-link'
import { ArrowLeft, ListChecks, Scale, Search, ExternalLink, GitBranch, BookOpen } from 'lucide-react'
import { readStaticJson } from '@/lib/static-data'
import { pickExampleStories, type LandingTopic } from '@/lib/landing-examples'
import { SITE_NAME } from '@/lib/site'

export const dynamic = 'force-static'
export const revalidate = false

export const metadata: Metadata = {
  title: `How to compare left, centre and right coverage of a story — ${SITE_NAME}`,
  description:
    'A short guide to comparing left, centre and right coverage of the same story: what to look for, how outlet labels work, and live examples from today\'s stories on NeutralWire.',
  alternates: { canonical: '/compare-left-centre-right-news' },
  openGraph: {
    title: 'How to compare left, centre and right coverage of a story',
    description:
      'What to look for when you compare how left, centre and right outlets cover the same story, with live examples from today\'s stories.',
    type: 'article',
    url: '/compare-left-centre-right-news',
    siteName: SITE_NAME,
  },
}

const SECTION_ICON = 'mt-1 h-5 w-5 shrink-0 text-foreground/70'

function H2({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <h2 className="mb-3 mt-10 flex items-center gap-2.5 text-lg font-bold">
      {icon}
      {children}
    </h2>
  )
}

function P({ children }: { children: React.ReactNode }) {
  return <p className="mb-3 text-sm leading-relaxed text-muted-foreground">{children}</p>
}

const SIDE_STYLES = {
  left: { label: 'Left', dot: 'bg-blue-500', text: 'text-blue-600 dark:text-blue-400' },
  center: { label: 'Centre', dot: 'bg-zinc-400', text: 'text-zinc-600 dark:text-zinc-400' },
  right: { label: 'Right', dot: 'bg-red-500', text: 'text-red-600 dark:text-red-400' },
} as const

export default function ComparePage() {
  const top = readStaticJson<{ topics?: LandingTopic[] }>('top-news.json')
  const examples = pickExampleStories(top?.topics, 3, 3)

  return (
    <div className="mx-auto min-h-screen max-w-3xl px-4 py-10 lg:px-6">
      <Link
        href="/"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to the stories
      </Link>

      <h1 className="mb-3 text-2xl font-bold tracking-tight">
        How to compare left, centre and right coverage of a story
      </h1>
      <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
        Most news stories are covered by many outlets. Each outlet chooses a
        different angle, headline word or detail to lead with. When you read one
        outlet, you see one framing. When you read several side by side, you see
        what they agree on and what only one side reports. This page shows a
        simple way to do that, and gives live examples from today&apos;s stories.
      </p>

      <H2 icon={<Search className={SECTION_ICON} />}>1. Start with one story, not one headline</H2>
      <P>
        Find an event that several outlets covered. On NeutralWire every story
        groups the articles about the same event, so you do not have to hunt for
        matching headlines. Open any story and you see every outlet that covered
        it on one page.
      </P>

      <H2 icon={<ListChecks className={SECTION_ICON} />}>2. Read the headlines from each side</H2>
      <P>
        Check the left, centre and right columns. Look at the words each outlet
        uses: what is in the headline, what is left out, and which fact leads
        the article. A neutral summary near the top shows the shared facts the
        outlets agree on.
      </P>

      <H2 icon={<Scale className={SECTION_ICON} />}>3. Remember what the labels mean</H2>
      <P>
        The left, centre and right labels describe an outlet&apos;s general
        editorial stance. They do not tell you whether a single article is true
        or false, and they never describe the facts of a story. Outlets on all
        sides can agree on the same facts, and one side can report a detail the
        others missed. Read the{' '}
        <Link href="/about" className="underline">
          explanation of how labels work
        </Link>
        .
      </P>

      <H2 icon={<ExternalLink className={SECTION_ICON} />}>4. Open the original articles</H2>
      <P>
        NeutralWire does not write the news and does not host full articles.
        Every headline links straight to the publisher. When a story matters to
        you, open at least two sources from different sides and read the full
        pieces.
      </P>

      <H2 icon={<BookOpen className={SECTION_ICON} />}>Live examples from today&apos;s stories</H2>
      {examples.length === 0 ? (
        <P>
          No example stories are in the build snapshot yet.{' '}
          <Link href="/" className="underline">
            Open today&apos;s stories
          </Link>{' '}
          to see the comparison.
        </P>
      ) : (
        <>
          <P>
            These stories are taken from the same build-time snapshot as the home
            feed. Each card shows how many outlets on each side covered the
            story. Open a card to see the full comparison.
          </P>
          <ul className="mt-4 space-y-3">
            {examples.map((ex) => (
              <li
                key={ex.id}
                className="rounded-xl border border-border bg-card/60 p-4 transition-shadow hover:shadow-md hover:shadow-black/5 dark:hover:shadow-black/20"
              >
                <Link
                  href={`/story/${encodeURIComponent(ex.id)}`}
                  className="text-sm font-bold leading-snug hover:underline"
                >
                  {ex.title}
                </Link>
                <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  {(['left', 'center', 'right'] as const).map((side) => {
                    const meta = SIDE_STYLES[side]
                    const names = ex.outlets[side]
                    const count = ex[side]
                    return (
                      <div key={side} className="rounded-lg border border-border bg-muted/30 p-2.5">
                        <div className="flex items-center justify-between">
                          <span className={`flex items-center gap-1.5 font-bold uppercase tracking-wider ${meta.text}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} aria-hidden />
                            {meta.label}
                          </span>
                          <span className="font-bold">{count}</span>
                        </div>
                        <p className="mt-1.5 leading-relaxed text-muted-foreground">
                          {names.length > 0 ? names.join(', ') : 'No coverage'}
                          {count > names.length ? ` + ${count - names.length} more` : ''}
                        </p>
                      </div>
                    )
                  })}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <H2 icon={<GitBranch className={SECTION_ICON} />}>See it on any story</H2>
      <P>
        Every story page on NeutralWire shows the outlet count, the split across
        the spectrum, the coverage on each side and a share link. You can also
        search for a topic or browse by category.
      </P>
      <div className="mt-6 flex flex-wrap gap-3 text-sm">
        <Link
          href="/"
          className="rounded-md bg-primary px-3 py-2 font-semibold text-primary-foreground hover:opacity-90"
        >
          Open today&apos;s stories
        </Link>
        <Link
          href="/free-ground-news-alternative"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Is NeutralWire a free Ground News alternative?
        </Link>
      </div>
    </div>
  )
}
