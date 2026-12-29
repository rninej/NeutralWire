import type { Metadata } from 'next'
import Link from 'next/link'
import {
  ArrowLeft,
  ArrowLeftRight,
  Code2,
  Database,
  ExternalLink,
  Puzzle,
  Unlock,
  Users,
} from 'lucide-react'
import { SITE_NAME } from '@/lib/site'
import { readStaticManifest } from '@/lib/static-data'
import { EMBED_HEIGHT, SITE_ORIGIN } from '@/lib/embed'
import { readCompareData } from '@/lib/compare-data'
import { buildCompareEmbedSnippet } from '@/lib/compare-embed'
import {
  buildEmbedDocs,
  buildEmbedDocsScript,
  type EmbedDocsData,
} from '@/lib/embed-docs'
import {
  OPEN_DATA_DOI,
  OPEN_DATA_DOI_URL,
  OPEN_DATA_LICENSE_URL,
} from '@/lib/open-data-schema'

export const dynamic = 'force-static'
export const revalidate = false

export const metadata: Metadata = {
  title: `Embed a story widget — publisher guide — ${SITE_NAME}`,
  description:
    'Add a NeutralWire story widget to your blog, news site or newsletter. Build an iframe snippet from a story URL or id. Free, no account, no tracking.',
  alternates: { canonical: '/embed/docs' },
  openGraph: {
    title: 'Embed a story widget — publisher guide — NeutralWire',
    description:
      'What the NeutralWire story widget shows, who it is for, and how to build a ready-to-paste iframe snippet from a story URL or id. Free, no account, no tracking.',
    type: 'article',
    url: '/embed/docs',
    siteName: SITE_NAME,
  },
}

const SECTION_ICON = 'mt-1 h-5 w-5 shrink-0 text-foreground/70'

export interface CompareEmbedExample {
  key: string
  aName: string
  bName: string
  snippet: string
}

const FALLBACK_COMPARE_EXAMPLE: CompareEmbedExample = {
  key: 'bbc-news-vs-fox-news',
  aName: 'BBC News',
  bName: 'Fox News',
  snippet: buildCompareEmbedSnippet({
    key: 'bbc-news-vs-fox-news',
    a: { name: 'BBC News' },
    b: { name: 'Fox News' },
  }),
}

function H2({
  icon,
  children,
}: {
  icon: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <h2 className="mb-3 mt-9 flex items-center gap-2.5 text-lg font-bold">
      {icon}
      {children}
    </h2>
  )
}

export function EmbedDocsView({
  docs,
  compareExample = null,
}: {
  docs: EmbedDocsData
  compareExample?: CompareEmbedExample | null
}) {
  const compare = compareExample ?? FALLBACK_COMPARE_EXAMPLE
  return (
    <div
      data-embed-docs
      className="mx-auto min-h-screen max-w-3xl px-4 py-10 lg:px-6"
    >
      <Link
        href="/embed"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to the embed tool
      </Link>

      <h1 className="mb-3 text-2xl font-bold tracking-tight">
        Embed the NeutralWire story widget
      </h1>
      <p className="mb-6 text-sm leading-relaxed text-muted-foreground">
        Add a small box to your page that shows how left, centre and right
        outlets cover one story. Copy one iframe snippet. No account is needed.
      </p>

      <section
        data-docs-section="shows"
        aria-labelledby="what-widget-shows"
        className="rounded-xl border border-border bg-card/40 p-4"
      >
        <H2 icon={<Puzzle className={SECTION_ICON} />}>
          <span id="what-widget-shows">What the widget shows</span>
        </H2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          It shows one story in three columns: left, centre and right. Each
          column lists outlet names and headlines, and each headline links to
          the publisher. A small link back to NeutralWire sits below the
          columns. The widget is 420 px tall and fits the width of its container.
        </p>
      </section>

      <section
        data-docs-section="who"
        aria-labelledby="who-it-is-for"
        className="mt-4 rounded-xl border border-border bg-card/40 p-4"
      >
        <H2 icon={<Users className={SECTION_ICON} />}>
          <span id="who-it-is-for">Who it is for</span>
        </H2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          It is for bloggers, small news sites and newsletters. Use it when you
          write about a story and want to show the coverage from all three
          sides. Paste the iframe snippet into your page or newsletter HTML.
        </p>
      </section>

      <section
        data-docs-section="free"
        aria-labelledby="free-no-tracking"
        className="mt-4 rounded-xl border border-border bg-card/40 p-4"
      >
        <H2 icon={<Unlock className={SECTION_ICON} />}>
          <span id="free-no-tracking">Free, no account, no tracking</span>
        </H2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          The widget is free. You do not need an account or a key. The embed
          page has no tracking scripts, no cookies and no ads.
        </p>
      </section>

      <section
        id="compare-embed"
        data-docs-section="compare"
        aria-labelledby="compare-embed-widget"
        className="mt-4 rounded-xl border border-border bg-card/40 p-4"
      >
        <H2 icon={<ArrowLeftRight className={SECTION_ICON} />}>
          <span id="compare-embed-widget">Embed a compare block</span>
        </H2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Compare pages also have a compact block for blogs, newsletters and
          newsrooms. It shows two outlets with their lean labels, the shared
          story count, up to 3 shared headline pairs and a short method line.
          The block links back to the matching NeutralWire compare page.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          It costs nothing and sets no cookies. The embed has no scripts and no
          tracking. Copy the snippet from any compare page under{' '}
          <strong className="font-semibold text-foreground">Put this on your site</strong>.
        </p>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          Example pair:{' '}
          <Link href={`/compare/${compare.key}`} className="underline">
            {compare.aName} vs {compare.bName} coverage
          </Link>
        </p>
        <pre className="mt-2 overflow-x-auto rounded-md border border-border bg-muted/50 px-3 py-2 text-xs">
          <code
            data-example-snippet="compare"
            data-example-compare-key={compare.key}
          >
            {compare.snippet}
          </code>
        </pre>
      </section>

      <section
        data-docs-section="feeds"
        aria-labelledby="rss-feeds"
        className="mt-4 rounded-xl border border-border bg-card/40 p-4"
      >
        <H2 icon={<ExternalLink className={SECTION_ICON} />}>
          <span id="rss-feeds">RSS feeds for readers and publishers</span>
        </H2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          NeutralWire publishes static RSS 2.0 feeds for every outlet, every
          compare pair and every dated archive day. Browse the full list,
          check each feed count and copy a feed URL from{' '}
          <Link href="/feeds" className="underline">
            /feeds/
          </Link>
          . The main wire feed stays at{' '}
          <Link href="/feed.xml" className="underline">
            /feed.xml
          </Link>
          .
        </p>
      </section>

      <H2 icon={<Code2 className={SECTION_ICON} />}>
        Build your snippet
      </H2>
      <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
        Paste a neutralwire.org story URL or a story id. The page checks it
        against the stories in the current NeutralWire export and builds the
        iframe snippet.
      </p>
      <div
        id="embed-docs-builder"
        data-embed-builder
        data-valid={docs.exampleId ? 'true' : 'false'}
        className="rounded-xl border border-border p-4"
      >
        <label
          htmlFor="embed-story-input"
          className="mb-1.5 block text-xs font-semibold"
        >
          NeutralWire story URL or story id
        </label>
        <input
          id="embed-story-input"
          name="story"
          type="text"
          defaultValue={
            docs.exampleId
              ? `${SITE_ORIGIN}/story/${docs.exampleId}`
              : ''
          }
          placeholder="https://neutralwire.org/story/a15i1dg8 or a15i1dg8"
          autoComplete="off"
          spellCheck={false}
          aria-describedby="embed-error"
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
        />
        <p
          id="embed-error"
          data-embed-error
          role="alert"
          hidden
          className="mt-2 text-xs font-medium text-red-600 dark:text-red-400"
        />
        <div className="mb-2 mt-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">
            Ready-to-paste snippet
          </h3>
          <button
            id="embed-copy"
            data-embed-copy
            type="button"
            disabled={!docs.exampleSnippet}
            className="rounded-md border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            Copy snippet
          </button>
        </div>
        <pre className="overflow-x-auto rounded-md border border-border bg-muted/50 px-3 py-2 text-xs">
          <code id="embed-snippet" data-embed-output>
            {docs.exampleSnippet ||
              'Paste a story URL or id above to see its snippet.'}
          </code>
        </pre>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          The iframe is {EMBED_HEIGHT} px tall and includes a link back to the
          story on NeutralWire.
        </p>
      </div>

      <H2 icon={<ExternalLink className={SECTION_ICON} />}>
        Example snippet
      </H2>
      {docs.exampleSnippet && docs.exampleId ? (
        <>
          <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
            This example uses story id{' '}
            <code className="rounded bg-muted px-1 py-0.5 text-xs">
              {docs.exampleId}
            </code>{' '}
            from the current snapshot. It always works.
          </p>
          <pre className="overflow-x-auto rounded-md border border-border bg-muted/50 px-3 py-2 text-xs">
            <code
              data-example-snippet="story"
              data-example-id={docs.exampleId}
            >
              {docs.exampleSnippet}
            </code>
          </pre>
        </>
      ) : (
        <p className="text-sm leading-relaxed text-muted-foreground">
          This build does not include the story snapshot, so the example snippet
          is not shown.
        </p>
      )}
      <p
        data-no-feed-widget
        className="mt-3 text-xs leading-relaxed text-muted-foreground"
      >
        There is no generic feed widget at <code>/embed</code> yet. The{' '}
        <Link href="/embed" className="underline">
          /embed page
        </Link>{' '}
        is a story picker, so this page has one example snippet only instead of
        two.
      </p>

      <p
        data-open-data-note
        className="mt-8 flex gap-2.5 rounded-xl border border-border bg-muted/20 p-4 text-sm leading-relaxed text-muted-foreground"
      >
        <Database className={SECTION_ICON} aria-hidden />
        <span>
          The data behind this widget is open under{' '}
          <a
            href={OPEN_DATA_LICENSE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="underline"
          >
            CC BY 4.0
          </a>{' '}
          with DOI{' '}
          <a
            href={OPEN_DATA_DOI_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="underline"
          >
            {OPEN_DATA_DOI}
          </a>
          . Read or download it from the{' '}
          <Link href="/data" className="underline">
            data page
          </Link>
          .
        </span>
      </p>

      <div className="mt-6 flex flex-wrap gap-3 text-sm">
        <Link
          href="/embed"
          className="rounded-md bg-primary px-3 py-2 font-semibold text-primary-foreground hover:opacity-90"
        >
          Open the embed tool
        </Link>
        <Link
          href="/data"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Open data
        </Link>
      </div>

      <script
        data-embed-docs-script
        dangerouslySetInnerHTML={{
          __html: buildEmbedDocsScript(docs.ids),
        }}
      />
    </div>
  )
}

export default function EmbedDocsPage() {
  const manifest = readStaticManifest()
  const docs = buildEmbedDocs(manifest.storyIds || [])
  const pair = readCompareData().pairs[0]
  const compareExample: CompareEmbedExample | null = pair
    ? {
        key: pair.key,
        aName: pair.a.name,
        bName: pair.b.name,
        snippet: buildCompareEmbedSnippet(pair),
      }
    : null
  return <EmbedDocsView docs={docs} compareExample={compareExample} />
}
