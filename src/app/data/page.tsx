import type { Metadata } from 'next'
import Link from '@/components/no-prefetch-link'
import {
  ArrowLeft,
  Database,
  Download,
  FileJson,
  Rss,
  Scale,
  Unlock,
} from 'lucide-react'
import { SITE_NAME } from '@/lib/site'
import { readStaticJson } from '@/lib/static-data'
import {
  OPEN_DATA_DOI_URL,
  OPEN_DATA_ZENODO_URL,
  serializeOpenDataJsonLd,
  type OpenDataSource,
} from '@/lib/open-data-schema'

export const dynamic = 'force-static'
export const revalidate = false

export const metadata: Metadata = {
  title: `Open data — ${SITE_NAME}`,
  description:
    `Download NeutralWire's open data as plain JSON: news outlets with a left, centre or right rating, and each story with its outlets. Free under CC BY 4.0; the code is MIT.`,
  alternates: { canonical: '/data' },
  openGraph: {
    title: 'NeutralWire open data',
    description:
      'News outlets with a left, centre or right rating, and each story with its outlets. Plain JSON, CC BY 4.0.',
    type: 'article',
    url: '/data',
    siteName: SITE_NAME,
  },
}

const REPO_URL = 'https://github.com/rninej/NeutralWire'
const SECTION_ICON = 'mt-1 h-5 w-5 shrink-0 text-foreground/70'
const DATASET_JSON_LD = serializeOpenDataJsonLd(readStaticJson<OpenDataSource>('open-data.json'))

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

export default function DataPage() {
  return (
    <div className="mx-auto min-h-screen max-w-3xl px-4 py-10 lg:px-6">
      <Link
        href="/"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to the stories
      </Link>

      <h1 className="mb-3 text-2xl font-bold tracking-tight">Open data</h1>
      <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
        NeutralWire publishes the snapshot the site uses as one plain JSON file.
        You can download it, read it and reuse it under CC BY 4.0. The file is
        built when the site deploys, from the same data the story pages show.
      </p>

      <P>
        Want the list in one place? See every outlet on the{' '}
        <Link href="/outlets" className="underline">
          outlets page
        </Link>
        , grouped left, centre and right with story counts.
      </P>

      <H2 icon={<Download className={SECTION_ICON} />}>Download</H2>
      <div className="mb-3 flex flex-wrap gap-3 text-sm">
        <a
          href="/data/open-data.json"
          download
          type="application/json"
          className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          <FileJson className="h-4 w-4" aria-hidden />
          open-data.json
        </a>
        <a
          href="/feed.xml"
          className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          <Rss className="h-4 w-4" aria-hidden />
          feed.xml
        </a>
      </div>
      <P>
        The direct JSON link is{' '}
        <code className="rounded bg-muted px-1 py-0.5 text-xs">
          https://neutralwire.org/data/open-data.json
        </code>
        . The RSS feed of top stories is at{' '}
        <code className="rounded bg-muted px-1 py-0.5 text-xs">
          https://neutralwire.org/feed.xml
        </code>
        .
      </P>
      <P>
        Cite this dataset: Jain, Arnav (2026). NeutralWire open data: outlet
        left, centre and right labels with story coverage (December 2026).{' '}
        <a
          href={OPEN_DATA_ZENODO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          Zenodo
        </a>
        .{' '}
        <a
          href={OPEN_DATA_DOI_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          {OPEN_DATA_DOI_URL}
        </a>{' '}
        (CC BY 4.0)
      </P>

      <H2 icon={<Database className={SECTION_ICON} />}>What the dataset holds</H2>
      <P>
        <strong>Outlets:</strong> one entry for each news outlet, with its id,
        name, homepage, country and one rating label: left, centre or right.
      </P>
      <P>
        <strong>Stories:</strong> one entry for each story in the snapshot, with
        its id, title, link on neutralwire.org, the number of outlets that
        covered it, and the list of those outlets with the rating label for each
        one and a link to the article.
      </P>

      <H2 icon={<Scale className={SECTION_ICON} />}>What the rating means</H2>
      <P>
        Each outlet gets one label for its general editorial lean: left, centre
        or right. The label describes the outlet, not the truth of a story. A
        story with outlets on all sides shows that spread in the bar.
      </P>
      <P>
        <strong>The rating is an editorial judgement, not a fact.</strong> People
        can and do disagree about it. The labels are set by hand in{' '}
        <code className="rounded bg-muted px-1 py-0.5 text-xs">
          src/lib/news-sources.ts
        </code>{' '}
        in the repository. They are roughly calibrated against public AllSides
        and Media Bias/Fact Check ratings. They are best-effort estimates, not
        authoritative. Anyone can open an issue to argue for a change.
      </P>

      <H2 icon={<Unlock className={SECTION_ICON} />}>Licence</H2>
      <P>
        The data is free to reuse under the{' '}
        <a
          href="https://creativecommons.org/licenses/by/4.0/"
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          Creative Commons Attribution 4.0 International licence (CC BY 4.0)
        </a>
        . The NeutralWire source code is separate: it is under the MIT licence.
      </P>
      <P>
        CC BY 4.0 covers NeutralWire&apos;s data: outlet labels, story grouping
        and counts. Headlines and links point to the publishers and stay their
        property.
      </P>

      <H2 icon={<FileJson className={SECTION_ICON} />}>Attribution</H2>
      <P>Copy this line when you reuse the data:</P>
      <pre className="mb-3 overflow-x-auto rounded-md border border-border bg-muted/50 px-3 py-2 text-xs">
        <code>Source: NeutralWire (neutralwire.org)</code>
      </pre>
      <P>
        More one-line examples and the licence terms are on the{' '}
        <Link href="/cite" className="underline">
          how to cite page
        </Link>
        .
      </P>
      <P>
        A link back to{' '}
        <a href="/" className="underline">
          neutralwire.org
        </a>{' '}
        is welcome. The code and the data live in the{' '}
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
        Also on Hugging Face:{' '}
        <a
          href="https://huggingface.co/datasets/neutralwire/neutralwire-open-data"
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          neutralwire-open-data
        </a>
      </P>
      <P>
        Try it:{' '}
        <a
          href="https://huggingface.co/spaces/neutralwire/left-centre-right"
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          left-centre-right demo on Hugging Face
        </a>
      </P>
      {DATASET_JSON_LD ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: DATASET_JSON_LD }}
        />
      ) : null}
    </div>
  )
}
