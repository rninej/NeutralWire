import type { Metadata } from 'next'
import Link from '@/components/no-prefetch-link'
import { ArrowLeft, BookOpen, FileText, Quote, Scale, Unlock } from 'lucide-react'
import { SITE_NAME } from '@/lib/site'

export const dynamic = 'force-static'
export const revalidate = false

export const metadata: Metadata = {
  title: `How to cite NeutralWire — ${SITE_NAME}`,
  description:
    'How to cite NeutralWire in one line: citation examples for a story page and the open data, the CC BY 4.0 licence for the open data, and the attribution line.',
  alternates: { canonical: '/cite' },
  openGraph: {
    title: 'How to cite NeutralWire',
    description:
      'One-line citation examples for NeutralWire stories and open data, with the licence and attribution line.',
    type: 'article',
    url: '/cite',
    siteName: SITE_NAME,
  },
}

const DOI_URL = 'https://doi.org/10.5281/zenodo.25737933'
const CC_URL = 'https://creativecommons.org/licenses/by/4.0/'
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

function CiteLine({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <pre
      data-cite={id}
      className="mb-3 overflow-x-auto rounded-md border border-border bg-muted/50 px-3 py-2 text-xs"
    >
      <code>{children}</code>
    </pre>
  )
}

export default function CitePage() {
  return (
    <div className="mx-auto min-h-screen max-w-3xl px-4 py-10 lg:px-6">
      <Link
        href="/"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to the stories
      </Link>

      <h1 className="mb-3 text-2xl font-bold tracking-tight">How to cite NeutralWire</h1>
      <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
        You can cite NeutralWire in a news story, a report, a paper or an AI
        answer. Each example below fits on one line. The open data is free
        under CC BY 4.0. The code is under the MIT licence.
      </p>

      <H2 icon={<Quote className={SECTION_ICON} />}>One-line citation examples</H2>

      <p className="mb-1 text-sm font-semibold">A story page</p>
      <CiteLine id="story">
        NeutralWire. “&lt;Story headline&gt;.” NeutralWire, &lt;date&gt;.
        https://neutralwire.org/story/&lt;id&gt;
      </CiteLine>
      <P>
        Open any{' '}
        <Link href="/" className="underline">
          story page
        </Link>{' '}
        and use its headline, its publish date and the story URL from the
        address bar.
      </P>

      <p className="mb-1 text-sm font-semibold">The site, or a left, centre and right comparison</p>
      <CiteLine id="site">
        NeutralWire. “Left, centre and right coverage of the same story.”
        https://neutralwire.org/
      </CiteLine>
      <P>
        Use this line for the home page, an outlet comparison, a country hub, a
        topic hub or a daily report.
      </P>

      <p className="mb-1 text-sm font-semibold">The open data (full citation)</p>
      <CiteLine id="dataset">
        Jain, Arnav (2026). NeutralWire open data: outlet left, centre and
        right labels with story coverage. Zenodo.
        https://doi.org/10.5281/zenodo.25737933
      </CiteLine>
      <P>
        Or cite the file directly: NeutralWire open data (CC BY 4.0),
        https://neutralwire.org/data/open-data.json.
      </P>

      <p className="mb-1 text-sm font-semibold">Short attribution line</p>
      <CiteLine id="attribution">Source: NeutralWire (neutralwire.org)</CiteLine>

      <H2 icon={<Scale className={SECTION_ICON} />}>Licence</H2>
      <P>
        <strong className="font-semibold text-foreground">Open data:</strong>{' '}
        <a
          href={CC_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          Creative Commons Attribution 4.0 International (CC BY 4.0)
        </a>
        . This covers NeutralWire&apos;s data: outlet labels, story grouping and
        counts. Give credit to NeutralWire and link to neutralwire.org when you
        reuse it.
      </P>
      <P>
        <strong className="font-semibold text-foreground">Code:</strong> MIT
        licence. The source is in the{' '}
        <a
          href={REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          NeutralWire repository on GitHub
        </a>
        .
      </P>
      <P>
        <strong className="font-semibold text-foreground">Headlines and links:</strong>{' '}
        they point to the publishers and stay their property. CC BY 4.0 does not
        cover third-party article text.
      </P>
      <P>
        <strong className="font-semibold text-foreground">How to cite a label:</strong>{' '}
        a left, centre or right label describes an outlet&apos;s general
        editorial stance. It is an editorial judgement, not a fact, and it says
        nothing about whether a story is true. The{' '}
        <Link href="/method" className="underline">
          method page
        </Link>{' '}
        explains how the counts work.
      </P>

      <H2 icon={<Unlock className={SECTION_ICON} />}>Data and machine-readable files</H2>
      <P>
        The dataset has a DOI:{' '}
        <a
          href={DOI_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          {DOI_URL}
        </a>
        . Download the JSON from the{' '}
        <Link href="/data" className="underline">
          open data page
        </Link>{' '}
        or from{' '}
        <a href="/data/open-data.json" className="underline">
          /data/open-data.json
        </a>
        .
      </P>
      <P>
        For AI answer engines and crawlers, the short guide is{' '}
        <a href="/llms.txt" className="underline">
          /llms.txt
        </a>{' '}
        and the longer guide is{' '}
        <a href="/llms-full.txt" className="underline">
          /llms-full.txt
        </a>
        .
      </P>

      <H2 icon={<BookOpen className={SECTION_ICON} />}>Useful pages</H2>
      <div className="mb-3 flex flex-wrap gap-3 text-sm">
        <Link
          href="/data"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          <FileText className="mr-1.5 inline h-4 w-4" aria-hidden />
          Open data
        </Link>
        <Link
          href="/method"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          How we count
        </Link>
        <Link
          href="/outlets"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Outlets
        </Link>
        <Link
          href="/"
          className="rounded-md bg-primary px-3 py-2 font-semibold text-primary-foreground hover:opacity-90"
        >
          Open today&apos;s stories
        </Link>
      </div>
    </div>
  )
}
