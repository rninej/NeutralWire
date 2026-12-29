import type { Metadata } from 'next'
import Link from '@/components/no-prefetch-link'
import {
  ArrowLeft,
  Check,
  X,
  Scale,
  Layers,
  Rss,
  GitBranch,
  Puzzle,
  Unlock,
} from 'lucide-react'
import { SITE_NAME } from '@/lib/site'
import {
  FAQ_ITEMS,
  serializeFaqJsonLd,
} from '@/lib/free-ground-news-faq'

export const dynamic = 'force-static'
export const revalidate = false

export const metadata: Metadata = {
  title: `Free Ground News alternative — ${SITE_NAME}`,
  description:
    'NeutralWire is a free news comparison site. It groups the same story from left, centre and right outlets and shows each side’s lean counts. No account is needed to read it.',
  alternates: { canonical: '/free-ground-news-alternative' },
  openGraph: {
    title: 'Free Ground News alternative — NeutralWire',
    description:
      'A free news comparison site that groups the same story from left, centre and right outlets and shows each side’s lean counts. No account needed to read.',
    type: 'article',
    url: '/free-ground-news-alternative',
    siteName: SITE_NAME,
  },
}

const REPO_URL = 'https://github.com/rninej/NeutralWire'
const DOI_URL = 'https://doi.org/10.5281/zenodo.25737933'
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

function Bullet({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5 text-sm leading-relaxed text-muted-foreground">
      {ok ? (
        <Check
          className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
          aria-hidden
        />
      ) : (
        <X
          className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
          aria-hidden
        />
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
        Free Ground News alternative
      </h1>
      <p
        data-direct-answer
        className="mb-3 text-sm leading-relaxed text-muted-foreground"
      >
        NeutralWire is a free news comparison site that groups the same story
        from left, centre and right outlets and shows how each side covers it.
        It costs nothing, and you do not need an account to read it.
      </p>
      <p className="mb-6 text-xs leading-relaxed text-muted-foreground">
        NeutralWire is an independent, open source project. It is not connected
        to Ground News and does not speak for it.
      </p>

      <H2 icon={<Scale className={SECTION_ICON} />}>What NeutralWire does today</H2>
      <P>
        One page shows one story across the political spectrum. You can read
        the headlines side by side, check the outlet counts, and open the
        original articles.
      </P>
      <ul className="mb-3 space-y-2">
        <Bullet ok>
          <strong className="font-semibold text-foreground">Story pages</strong>{' '}
          group the same story from left, centre and right outlets. Each page
          shows the per-outlet lean counts for left, centre and right, plus a
          link to every original article.
        </Bullet>
        <Bullet ok>
          <strong className="font-semibold text-foreground">
            1,000 story pages
          </strong>{' '}
          are built at deploy time from a snapshot of up to 2,000 recent
          stories. Each page is static and loads fast.
        </Bullet>
        <Bullet ok>
          An <strong className="font-semibold text-foreground">embeddable widget</strong>{' '}
          shows a story’s left, centre and right split on your own site. Copy
          the iframe snippet from the{' '}
          <Link href="/embed" className="underline">
            embed page
          </Link>
          .
        </Bullet>
        <Bullet ok>
          An <strong className="font-semibold text-foreground">RSS feed</strong>{' '}
          is at{' '}
          <a href="/feed.xml" className="underline">
            /feed.xml
          </a>
          . A JSON feed is at{' '}
          <a href="/feed.json" className="underline">
            /feed.json
          </a>
          .
        </Bullet>
        <Bullet ok>
          <strong className="font-semibold text-foreground">Open data</strong>{' '}
          is published under CC BY 4.0 with a DOI:{' '}
          <a
            href={DOI_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="underline"
          >
            10.5281/zenodo.25737933
          </a>
          . Download the snapshot from the{' '}
          <Link href="/data" className="underline">
            data page
          </Link>
          .
        </Bullet>
        <Bullet ok>
          A <strong className="font-semibold text-foreground">browser extension</strong>{' '}
          for Firefox, Chrome and Edge is in the repository. The Firefox add-on
          is still in Mozilla review; until it is approved, you can load the
          extension files by hand. See the{' '}
          <Link href="/extension" className="underline">
            extension page
          </Link>
          .
        </Bullet>
        <Bullet ok>
          <strong className="font-semibold text-foreground">No tracking or ads on story pages.</strong>{' '}
          There are no ads, no ad tracking and no account wall. A cookieless
          page counter counts page views without cookies or IP addresses.
        </Bullet>
      </ul>

      <H2 icon={<X className={SECTION_ICON} />}>What NeutralWire does not do yet</H2>
      <ul className="mb-3 space-y-2">
        <Bullet ok={false}>
          There is no mobile app yet. NeutralWire has no iOS or Android app;
          you can read the site in a mobile browser.
        </Bullet>
        <Bullet ok={false}>
          There is no personalised feed yet. Everyone sees the same story list
          for each category and country.
        </Bullet>
        <Bullet ok={false}>
          Notifications are not turned on by default. Push notifications stay
          off unless you choose to turn them on.
        </Bullet>
      </ul>
      <P>
        NeutralWire does not write the news and does not host full articles.
        Every headline links straight to the publisher. The left, centre and
        right labels describe an outlet’s general stance, not the facts of a
        single story.
      </P>

      <section
        id="faq"
        data-faq-block
        aria-labelledby="faq-heading"
        className="mt-10"
      >
        <h2
          id="faq-heading"
          className="mb-4 flex items-center gap-2.5 text-lg font-bold"
        >
          <Layers className={SECTION_ICON} />
          Frequently asked questions
        </h2>
        <div className="space-y-4">
          {FAQ_ITEMS.map((item) => (
            <div key={item.question} data-faq-item>
              <h3 className="text-sm font-bold">{item.question}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {item.answer}
              </p>
            </div>
          ))}
        </div>
      </section>

      <H2 icon={<Unlock className={SECTION_ICON} />}>Open source</H2>
      <P>
        The NeutralWire code is public on GitHub under the MIT licence. Read
        it, check the outlet list, or open an issue.
      </P>
      <div className="mt-6 flex flex-wrap gap-3 text-sm">
        <Link
          href="/"
          className="rounded-md bg-primary px-3 py-2 font-semibold text-primary-foreground hover:opacity-90"
        >
          Open today&apos;s stories
        </Link>
        <Link
          href="/alternatives"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Compare news alternatives
        </Link>
        <a
          href={REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          <GitBranch className="h-4 w-4" aria-hidden />
          Read the code on GitHub
        </a>
      </div>

      <H2 icon={<Rss className={SECTION_ICON} />}>Follow NeutralWire</H2>
      <P>
        Use the{' '}
        <a href="/feed.xml" className="underline">
          RSS feed
        </a>{' '}
        or the{' '}
        <a href="/feed.json" className="underline">
          JSON feed
        </a>
        . For the full comparison with other tools, read{' '}
        <Link href="/alternatives" className="underline">
          the alternatives page
        </Link>
        .
      </P>

      <H2 icon={<Puzzle className={SECTION_ICON} />}>Try it on any story</H2>
      <P>
        Open{' '}
        <Link href="/" className="underline">
          today’s stories
        </Link>{' '}
        and pick any story. You will see the outlet count, the split across
        left, centre and right, and the headlines from each side.
      </P>

      <script
        type="application/ld+json"
        data-faq-jsonld=""
        dangerouslySetInnerHTML={{ __html: serializeFaqJsonLd() }}
      />
    </div>
  )
}
