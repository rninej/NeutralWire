import type { Metadata } from 'next'
import Link from '@/components/no-prefetch-link'
import {
  ArrowLeft,
  Rss,
  Layers,
  Scale,
  Unlock,
  GitBranch,
  Mail,
} from 'lucide-react'
import { StarOnGitHub } from '@/components/star-on-github'

export const metadata: Metadata = {
  title: 'How NeutralWire works — NeutralWire',
  description:
    'Where NeutralWire gets its news, how it groups stories, how outlets get a left, centre or right label, and how to help. Free and open source, MIT licence.',
  alternates: { canonical: '/about' },
}

const CONTACT_EMAIL = 'moneyisbroken@gmail.com'
const REPO_URL = 'https://github.com/rninej/NeutralWire'
const SECTION_ICON = 'mt-1 h-5 w-5 shrink-0 text-foreground/70'

function H2({
  icon,
  children,
}: {
  icon: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <h2 className="mb-3 mt-10 flex items-center gap-2.5 text-lg font-bold">
      {icon}
      {children}
    </h2>
  )
}

function P({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
      {children}
    </p>
  )
}

export default function AboutPage() {
  return (
    <div className="mx-auto min-h-screen max-w-3xl px-4 py-10 lg:px-6">
      <Link
        href="/"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to the stories
      </Link>

      <h1 className="mb-3 text-2xl font-bold tracking-tight">How NeutralWire works</h1>
      <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
        NeutralWire puts the same story from left, centre and right outlets on
        one page. This page says where the news comes from, how a story is put
        together, and how each outlet gets its lean label.
      </p>

      <H2 icon={<Rss className={SECTION_ICON} />}>Where the news comes from</H2>
      <P>
        Headlines and article text come from public sources: GDELT, public RSS
        feeds and news APIs. NeutralWire does not write the news and does not
        host the full articles. Every headline links straight to the publisher.
      </P>

      <H2 icon={<Layers className={SECTION_ICON} />}>How a story is grouped</H2>
      <P>
        Articles about the same event are put into one story. A story shows how
        many outlets covered it, the lean of each outlet, and a short summary of
        what they say. Categories, search and country detection work on the same
        data.
      </P>

      <H2 icon={<Scale className={SECTION_ICON} />}>How outlets get a lean label</H2>
      <P>
        Each outlet has one label: left, centre or right. The labels live in a
        single public file in the repository, so anyone can read them and anyone
        can argue a change. Labels describe the outlet, never the truth of a
        story, and a story with outlets on all sides shows that spread in the
        bar.
      </P>

      <H2 icon={<Unlock className={SECTION_ICON} />}>Free, and open source</H2>
      <P>
        Every feature is free: news, categories, search, story pages, themes,
        the monthly counter, the feed and the email digest. There are no ads, no
        paywalls and nothing for sale. The code is open under the MIT licence, so
        you can read it, change it and run your own copy. The only optional
        extra is an account, which syncs settings across devices.
      </P>

      <H2 icon={<GitBranch className={SECTION_ICON} />}>How to help</H2>
      <P>
        Issues labelled <code className="rounded bg-muted px-1 py-0.5 text-xs">good first issue</code>{' '}
        are small and clear. Bug reports, a wrong lean label, a feed that broke
        and new ideas are all useful. Read the contributing guide in the
        repository first.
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
        <a
          href={`${REPO_URL}/issues`}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Open issues
        </a>
        <StarOnGitHub className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 font-medium hover:bg-muted" />
      </div>

      <H2 icon={<Mail className={SECTION_ICON} />}>Contact</H2>
      <P>
        Send a correction or a question to{' '}
        <a href={`mailto:${CONTACT_EMAIL}`} className="underline">
          {CONTACT_EMAIL}
        </a>
        . See the{' '}
        <Link href="/privacy" className="underline">
          privacy policy
        </Link>{' '}
        for what the site stores.
      </P>
    </div>
  )
}
