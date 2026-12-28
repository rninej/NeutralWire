import type { Metadata } from 'next'
import Link from 'next/link'
import {
  ArrowLeft,
  Check,
  X,
  Scale,
  Unlock,
  Layers,
  Rss,
  GitBranch,
  Search,
} from 'lucide-react'
import { SITE_NAME } from '@/lib/site'

export const dynamic = 'force-static'
export const revalidate = false

export const metadata: Metadata = {
  title: `A free alternative to Ground News? What ${SITE_NAME} is and does — ${SITE_NAME}`,
  description:
    'Is NeutralWire a free Ground News alternative? Here is an honest answer: what NeutralWire is, what it does, what it does not do, and how it differs from Ground News. Free and open source, MIT licence.',
  alternates: { canonical: '/free-ground-news-alternative' },
  openGraph: {
    title: 'Is NeutralWire a free Ground News alternative?',
    description:
      'An honest answer: what NeutralWire is, what it does, what it does not do, and how it differs from Ground News.',
    type: 'article',
    url: '/free-ground-news-alternative',
    siteName: SITE_NAME,
  },
}

const REPO_URL = 'https://github.com/rninej/NeutralWire'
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

function Bullet({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5 text-sm leading-relaxed text-muted-foreground">
      {ok ? (
        <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
      ) : (
        <X className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      )}
      <span>{children}</span>
    </li>
  )
}

export default function GroundNewsAlternativePage() {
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
        Is NeutralWire a free Ground News alternative?
      </h1>
      <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
        Short answer: NeutralWire does one job that Ground News also does — it
        shows how left, centre and right outlets cover the same story — and it
        does that job for free, with open source code. It is not a copy of
        Ground News and it does not have every feature Ground News has. This
        page explains what NeutralWire is and what it does, so you can decide
        if it fits what you need.
      </p>

      <H2 icon={<Scale className={SECTION_ICON} />}>What Ground News is</H2>
      <P>
        Ground News is a separate commercial news service. It compares how
        outlets across the political spectrum cover a story, and it also offers
        its own extra features, plans and apps. Its features, prices and terms
        can change, so check{' '}
        <a
          href="https://ground.news"
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          ground.news
        </a>{' '}
        for what it offers today. NeutralWire is not connected to Ground News
        and does not speak for it.
      </P>

      <H2 icon={<Layers className={SECTION_ICON} />}>What NeutralWire does</H2>
      <P>
        NeutralWire puts the same story from left, centre and right outlets on
        one page. Every story shows the outlets that covered it, how the
        coverage splits across the spectrum, and a link to every original
        article. It is free, has no ads and has nothing for sale.
      </P>
      <ul className="mb-3 space-y-2">
        <Bullet ok>
          Groups articles about the same event into one story, so you do not
          have to match headlines by hand.
        </Bullet>
        <Bullet ok>
          Labels each outlet left, centre or right from one public list in the
          repository. Labels describe the outlet, not the facts of a story.
        </Bullet>
        <Bullet ok>
          Shows each side&apos;s headlines side by side, with links straight to
          the publisher.
        </Bullet>
        <Bullet ok>
          Adds a short neutral summary of what the outlets agree on.
        </Bullet>
        <Bullet ok>
          Lets you browse by category, search, auto-detect your country, pick a
          theme, and share any story with a ready-made image.
        </Bullet>
        <Bullet ok>
          Runs as a website and an installable web app. No account is needed for
          the news.
        </Bullet>
        <Bullet ok>
          Is free and open source under the MIT licence. You can read the code,
          change it and run your own copy.
        </Bullet>
      </ul>

      <H2 icon={<X className={SECTION_ICON} />}>What NeutralWire does not do</H2>
      <ul className="mb-3 space-y-2">
        <Bullet ok={false}>
          It does not have every feature Ground News offers. If you need a
          specific Ground News feature, check Ground News directly.
        </Bullet>
        <Bullet ok={false}>
          It does not write or report the news, and it does not host full
          articles. Headlines and links belong to their publishers.
        </Bullet>
        <Bullet ok={false}>
          It does not rate the truth of a single article. The lean label is
          about the outlet&apos;s general stance, never about whether one story
          is right.
        </Bullet>
        <Bullet ok={false}>
          It has no paid plans, no ads and no sponsorship in the feed.
        </Bullet>
      </ul>

      <H2 icon={<Unlock className={SECTION_ICON} />}>Why it is free</H2>
      <P>
        NeutralWire is a small open source project. The code is under the MIT
        licence, so anyone can inspect it, fix it or run their own copy. There
        is no paywall and no feature held back for paying users. The{' '}
        <Link href="/about" className="underline">
          How NeutralWire works
        </Link>{' '}
        page explains the sources, story grouping and labels in more detail.
      </P>

      <H2 icon={<Rss className={SECTION_ICON} />}>Where the news comes from</H2>
      <P>
        Headlines and article snippets come from public sources: GDELT, public
        RSS feeds and news APIs. Stories update through the day. You can also
        follow the site with its RSS feed at{' '}
        <a href="/feed.xml" className="underline">
          /feed.xml
        </a>
        .
      </P>

      <H2 icon={<Search className={SECTION_ICON} />}>How to compare a story yourself</H2>
      <P>
        Open any story, read the left, centre and right columns, then open the
        original articles from at least two sides. Our guide shows the steps
        with live examples from today&apos;s stories.
      </P>
      <div className="mt-6 flex flex-wrap gap-3 text-sm">
        <Link
          href="/"
          className="rounded-md bg-primary px-3 py-2 font-semibold text-primary-foreground hover:opacity-90"
        >
          Open today&apos;s stories
        </Link>
        <Link
          href="/compare-left-centre-right-news"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          How to compare left, centre and right coverage
        </Link>
      </div>

      <H2 icon={<GitBranch className={SECTION_ICON} />}>Open source</H2>
      <P>
        Read the code, check the outlet label list or open an issue on GitHub.
        A wrong label or a broken feed is always useful to report.
      </P>
      <div className="mt-6 flex flex-wrap gap-3 text-sm">
        <a
          href={REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Read the code on GitHub
        </a>
      </div>
    </div>
  )
}
