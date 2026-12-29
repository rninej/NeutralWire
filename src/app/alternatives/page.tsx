import type { Metadata } from 'next'
import Link from '@/components/no-prefetch-link'
import { ArrowLeft, Check, ExternalLink, GitBranch, Puzzle, Scale } from 'lucide-react'
import { SITE_NAME } from '@/lib/site'

export const dynamic = 'force-static'
export const revalidate = false

export const metadata: Metadata = {
  title: `Free Ground News alternative that shows left, centre and right coverage — ${SITE_NAME}`,
  description:
    'A fair comparison of NeutralWire, Ground News, AllSides and Memeorandum: price, account needed, open source, outlets covered, and how each labels left, centre and right. NeutralWire is free, open source and needs no account to read.',
  alternates: { canonical: '/alternatives' },
  openGraph: {
    title: 'Free Ground News alternative that shows left, centre and right coverage',
    description:
      'Compare NeutralWire, Ground News, AllSides and Memeorandum on price, account, open source, outlet count and left, centre and right labels.',
    type: 'article',
    url: '/alternatives',
    siteName: SITE_NAME,
  },
}

const REPO_URL = 'https://github.com/rninej/NeutralWire'

interface ToolRow {
  name: string
  url: string | null
  price: string
  account: string
  openSource: boolean
  outlets: string
  labels: string
  stronger: string
}

// NeutralWire facts come from this repository: 96 outlet ids in
// src/lib/news-sources.ts and a 2,000-story snapshot cap in
// scripts/export-static-data.mjs. Rival facts are public figures as of
// December 2026 and can change; check each service for current details.
const TOOLS: ToolRow[] = [
  {
    name: 'NeutralWire',
    url: null,
    price: 'Free. No ads, no paid plans.',
    account: 'No account needed to read. An account is optional and only syncs settings.',
    openSource: true,
    outlets: '96 outlets. The snapshot holds up to 2,000 recent stories.',
    labels:
      'Left, centre or right: one label per outlet, set by hand in one public file. The label describes the outlet, not a single story.',
    stronger:
      'Not as wide as Ground News: no native iOS or Android app, no factuality or ownership scores, and no Blindspot feed.',
  },
  {
    name: 'Ground News',
    url: 'https://ground.news',
    price:
      'Free plan with limits. Paid plans from about $3.99 a month (Premium; $39.99 a year on the web) to $99.99 a year (Vantage). US prices, as of December 2026.',
    account:
      'A free account is used for the full app and saved stories; some story pages can be read without sign-in.',
    openSource: false,
    outlets: 'More than 50,000 sources (company figure, as of December 2026).',
    labels:
      'Five labels: left, lean left, centre, lean right, right. It averages ratings from AllSides, Ad Fontes Media and Media Bias/Fact Check. Ratings describe the outlet. Factuality and ownership data cost extra.',
    stronger:
      'Far more outlets, plus iOS and Android apps, a Blindspot feed, and factuality and ownership data.',
  },
  {
    name: 'AllSides',
    url: 'https://www.allsides.com',
    price:
      'Free to read. An optional paid membership starts at $4.99 a month (Reader, as of December 2026).',
    account: 'No account needed to read. A free account is optional.',
    openSource: false,
    outlets: 'More than 2,400 rated sources (AllSides figure, as of December 2026).',
    labels:
      'Five labels: left, lean left, centre, lean right, right, plus a -6 to +6 meter. Ratings come from multipartisan surveys and editorial reviews, and describe outlets and writers.',
    stronger:
      'Publishes a detailed rating method, rates far more sources, and keeps a long-running bias-rating database.',
  },
  {
    name: 'Memeorandum',
    url: 'https://memeorandum.com',
    price: 'Free.',
    account: 'No account needed.',
    openSource: false,
    outlets:
      'A selected set of political news sites and blogs. It does not publish a source count.',
    labels:
      'No left, centre or right labels. It is an automated political-news aggregator that ranks stories by how much commentators link to them.',
    stronger:
      'A fast, simple view of what US political commentators are discussing right now.',
  },
]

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

function ToolName({ row }: { row: ToolRow }) {
  if (!row.url) return <span className="font-bold">{row.name}</span>
  return (
    <a
      href={row.url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex flex-wrap items-center gap-1 font-bold underline decoration-border underline-offset-2 hover:decoration-foreground"
    >
      {row.name}
      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
    </a>
  )
}

export default function AlternativesPage() {
  return (
    <div className="mx-auto min-h-screen max-w-4xl px-4 py-10 lg:px-6">
      <Link
        href="/"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to the stories
      </Link>

      <h1 className="mb-3 text-2xl font-bold tracking-tight">
        Free Ground News alternative that shows left, centre and right coverage
      </h1>
      <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
        NeutralWire compares how left, centre and right outlets cover the same
        story. This page sets it next to Ground News, AllSides and Memeorandum
        on the facts that matter: price, whether you need an account, open
        source, how many outlets each one covers, and how each one labels
        left, centre and right. Where a rival does more, we say so.
      </p>
      <p className="mb-6 text-xs leading-relaxed text-muted-foreground">
        Facts checked December 2026. Competitor prices, plans and features can
        change, so check their own sites for current details. NeutralWire is
        not connected to these services and does not speak for them.
      </p>

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[820px] table-fixed border-collapse text-left text-sm">
          <caption className="sr-only">
            Comparison of NeutralWire, Ground News, AllSides and Memeorandum
          </caption>
          <colgroup>
            <col className="w-[13%]" />
            <col className="w-[15%]" />
            <col className="w-[14%]" />
            <col className="w-[9%]" />
            <col className="w-[15%]" />
            <col className="w-[19%]" />
            <col className="w-[15%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-border bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
              <th scope="col" className="px-3 py-3 font-bold">Tool</th>
              <th scope="col" className="px-3 py-3 font-bold">Price</th>
              <th scope="col" className="px-3 py-3 font-bold">Account needed</th>
              <th scope="col" className="px-3 py-3 font-bold">Open source</th>
              <th scope="col" className="px-3 py-3 font-bold">Outlets covered</th>
              <th scope="col" className="px-3 py-3 font-bold">Left / centre / right labels</th>
              <th scope="col" className="px-3 py-3 font-bold">Where it is stronger</th>
            </tr>
          </thead>
          <tbody>
            {TOOLS.map((row) => (
              <tr
                key={row.name}
                className="border-b border-border align-top last:border-0"
              >
                <th scope="row" className="px-3 py-3 text-left">
                  <ToolName row={row} />
                </th>
                <td className="px-3 py-3 leading-relaxed text-muted-foreground">{row.price}</td>
                <td className="px-3 py-3 leading-relaxed text-muted-foreground">{row.account}</td>
                <td className="px-3 py-3 leading-relaxed text-muted-foreground">
                  {row.openSource ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                      <Check className="h-4 w-4" aria-hidden />
                      Yes, MIT licence
                    </span>
                  ) : (
                    'No'
                  )}
                </td>
                <td className="px-3 py-3 leading-relaxed text-muted-foreground">{row.outlets}</td>
                <td className="px-3 py-3 leading-relaxed text-muted-foreground">{row.labels}</td>
                <td className="px-3 py-3 leading-relaxed text-muted-foreground">{row.stronger}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <H2 icon={<Scale className={SECTION_ICON} />}>How to read this table</H2>
      <P>
        A left, centre or right label is an editorial judgement about an
        outlet, not a fact about a single article. People can and do disagree
        about labels, so check the method each service publishes. NeutralWire
        sets its labels by hand in one public file in its repository, roughly
        calibrated against public AllSides and Media Bias/Fact Check ratings.
      </P>
      <P>
        NeutralWire does not write the news and does not host full articles.
        Every headline links straight to the publisher. The site has no ads and
        no ad tracking. A cookieless page counter (GoatCounter) counts page
        views on the public site without cookies or IP addresses. An account is
        optional and only syncs settings.
      </P>

      <H2 icon={<GitBranch className={SECTION_ICON} />}>Open source</H2>
      <P>
        The NeutralWire code is public on GitHub under the MIT licence — read
        it, check the outlet list, or open an issue:{' '}
        <a
          href={REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          github.com/rninej/NeutralWire
        </a>
        .
      </P>

      <H2 icon={<Puzzle className={SECTION_ICON} />}>While you read other sites</H2>
      <P>
        You can also see the same left, centre and right comparison on other
        news sites with the{' '}
        <Link href="/extension" className="underline">
          NeutralWire browser extension
        </Link>
        .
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
