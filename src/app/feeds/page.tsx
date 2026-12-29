import type { Metadata } from 'next'
import { readFeedCatalog, readFeedCatalogSize } from '@/lib/feeds-data'
import { FEED_SITE_URL, renderOpml } from '@/lib/feeds-core.mjs'
import { SITE_NAME } from '@/lib/site'

export const dynamic = 'force-static'
export const revalidate = false

export const metadata: Metadata = {
  title: `RSS feeds — every outlet, country, comparison, day and week — ${SITE_NAME}`,
  description:
    'Browse every NeutralWire RSS feed: outlet feeds, country feeds, compare pair feeds, dated archive feeds and weekly feeds. Copy a feed URL and follow the stories in any feed reader.',
  alternates: { canonical: '/feeds' },
  openGraph: {
    title: 'NeutralWire RSS feeds',
    description:
      'Every outlet feed, country feed, compare pair feed, dated archive feed and weekly feed on NeutralWire in one static list.',
    type: 'website',
    url: '/feeds',
    siteName: SITE_NAME,
  },
}

const COPY_SCRIPT = `
(function () {
  function fallbackCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try { document.execCommand('copy'); } finally { document.body.removeChild(area); }
  }
  function markCopied(button) {
    var label = button.querySelector('[data-feed-copy-label]');
    if (label) label.textContent = 'Copied';
    if (button._nwTimer) clearTimeout(button._nwTimer);
    button._nwTimer = setTimeout(function () {
      if (label) label.textContent = 'Copy URL';
    }, 2000);
  }
  function copy(button) {
    var url = button.getAttribute('data-feed-copy-url') || '';
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { markCopied(button); }, function () {
        try { fallbackCopy(url); markCopied(button); } catch (e) {}
      });
    } else {
      try { fallbackCopy(url); markCopied(button); } catch (e) {}
    }
  }
  document.addEventListener('click', function (event) {
    var target = event.target;
    var button = target && target.closest ? target.closest('[data-feed-copy-url]') : null;
    if (!button) return;
    event.preventDefault();
    copy(button);
  });
})();
`

interface FeedRow {
  key: string
  label: string
  feedPath: string
  count: number
}

function absoluteFeedUrl(feedPath: string): string {
  return `${FEED_SITE_URL}${feedPath}`
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${bytes} B`
}

function FeedRows({ kind, rows }: { kind: 'outlet' | 'pair' | 'date' | 'week' | 'country'; rows: FeedRow[] }) {
  return (
    <ul className="divide-y divide-border rounded-xl border border-border text-sm">
      {rows.map((row) => {
        const url = absoluteFeedUrl(row.feedPath)
        return (
          <li
            key={row.key}
            data-feed-kind={kind}
            data-feed-url={url}
            data-feed-count={row.count}
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
          >
            <span className="min-w-0">
              <a href={row.feedPath} className="break-all font-medium underline">
                {url}
              </a>{' '}
              <span className="text-xs text-muted-foreground">
                {row.label} · {row.count} {row.count === 1 ? 'item' : 'items'}
              </span>
            </span>
            <button
              type="button"
              data-feed-copy-url={url}
              className="rounded-md border border-border px-2 py-1 text-xs font-semibold hover:bg-muted"
              aria-label={`Copy feed URL for ${row.label}`}
            >
              <span data-feed-copy-label>Copy URL</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export function FeedsIndexView() {
  const catalog = readFeedCatalog()
  const outletRows: FeedRow[] = catalog.outlets.map((feed) => ({
    key: feed.slug,
    label: feed.name,
    feedPath: feed.feedPath,
    count: feed.count,
  }))
  const pairRows: FeedRow[] = catalog.pairs.map((feed) => ({
    key: feed.key,
    label: `${feed.a.name} vs ${feed.b.name}`,
    feedPath: feed.feedPath,
    count: feed.count,
  }))
  const dateRows: FeedRow[] = catalog.dates.map((feed) => ({
    key: feed.date,
    label: feed.humanDate,
    feedPath: feed.feedPath,
    count: feed.count,
  }))
  const weekRows: FeedRow[] = catalog.weeks.map((feed) => ({
    key: feed.key,
    label: feed.humanRange || feed.key,
    feedPath: feed.feedPath,
    count: feed.count,
  }))
  const countryRows: FeedRow[] = catalog.countries.map((feed) => ({
    key: feed.slug,
    label: feed.name,
    feedPath: feed.feedPath,
    count: feed.count,
  }))
  const total = outletRows.length + pairRows.length + dateRows.length + weekRows.length + countryRows.length
  const opmlSize = Buffer.byteLength(renderOpml(catalog), 'utf8')
  const catalogSize = readFeedCatalogSize()
  const downloads = [
    {
      href: '/feeds/neutralwire.opml',
      label: 'neutralwire.opml',
      type: 'text/x-opml',
      bytes: opmlSize,
      description: `OPML 2.0 file with all ${total} feeds, ready to import into a feed reader.`,
    },
    {
      href: '/data/feeds.json',
      label: 'feeds.json',
      type: 'application/json',
      bytes: catalogSize,
      description: 'JSON feed catalogue with every feed title, path and item count.',
    },
  ]

  return (
    <div
      data-feeds-index
      data-feed-total={total}
      className="mx-auto min-h-screen max-w-4xl px-4 py-10 lg:px-6"
    >
      <a href="/" className="mb-8 inline-block text-sm text-muted-foreground hover:underline">
        ← NeutralWire
      </a>
      <h1 className="mb-3 text-2xl font-bold tracking-tight md:text-3xl">RSS feeds</h1>
      <p className="mb-2 text-sm leading-relaxed text-muted-foreground">
        {outletRows.length} outlet feeds, {countryRows.length} country feeds,{' '}
        {pairRows.length} compare pair feeds, {dateRows.length} dated archive feeds and {weekRows.length} weekly feeds.
        Every feed is static RSS 2.0 with real story titles, links, dates and
        descriptions. Copy a feed URL into any feed reader.
      </p>
      <p className="mb-8 text-sm leading-relaxed text-muted-foreground">
        Main wire feed:{' '}
        <a href="/feed.xml" className="underline">
          {FEED_SITE_URL}/feed.xml
        </a>
        . All feeds are free, have no tracking and cost no visit to load in a feed reader.
      </p>

      <section
        data-feed-downloads
        aria-labelledby="feeds-downloads-heading"
        className="mb-8 rounded-xl border border-border p-4"
      >
        <h2 id="feeds-downloads-heading" className="mb-2 text-lg font-bold">
          Download all feeds
        </h2>
        <ul className="space-y-2 text-sm">
          {downloads.map((item) => (
            <li
              key={item.href}
              data-download-path={item.href}
              data-download-bytes={item.bytes}
              data-download-size={formatFileSize(item.bytes)}
            >
              <a href={item.href} download type={item.type} className="font-medium underline">
                {item.label}
              </a>{' '}
              <span className="text-xs text-muted-foreground">
                {formatFileSize(item.bytes)}
              </span>
              <span className="block text-xs leading-relaxed text-muted-foreground">
                {item.description}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section data-feed-group="outlets" aria-labelledby="feeds-outlets-heading" className="mb-8">
        <h2 id="feeds-outlets-heading" className="mb-2 text-lg font-bold">
          Outlets ({outletRows.length})
        </h2>
        <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
          Newest 30 stories for each outlet.
        </p>
        <FeedRows kind="outlet" rows={outletRows} />
      </section>

      <section data-feed-group="countries" aria-labelledby="feeds-countries-heading" className="mb-8">
        <h2 id="feeds-countries-heading" className="mb-2 text-lg font-bold">
          Countries ({countryRows.length})
        </h2>
        <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
          Newest 30 stories from each country&apos;s outlets.
        </p>
        <FeedRows kind="country" rows={countryRows} />
      </section>

      <section data-feed-group="pairs" aria-labelledby="feeds-pairs-heading" className="mb-8">
        <h2 id="feeds-pairs-heading" className="mb-2 text-lg font-bold">
          Compare pairs ({pairRows.length})
        </h2>
        <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
          Newest 30 shared stories for each outlet pair.
        </p>
        <FeedRows kind="pair" rows={pairRows} />
      </section>

      <section data-feed-group="weekly" aria-labelledby="feeds-weekly-heading" className="mb-8">
        <h2 id="feeds-weekly-heading" className="mb-2 text-lg font-bold">
          Weekly ({weekRows.length})
        </h2>
        <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
          Every story in each 7-day ISO week.
        </p>
        <FeedRows kind="week" rows={weekRows} />
      </section>

      <section data-feed-group="dates" aria-labelledby="feeds-dates-heading">
        <h2 id="feeds-dates-heading" className="mb-2 text-lg font-bold">
          Days ({dateRows.length})
        </h2>
        <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
          Every story in the snapshot for each UTC day.
        </p>
        <FeedRows kind="date" rows={dateRows} />
      </section>

      <script dangerouslySetInnerHTML={{ __html: COPY_SCRIPT }} />
    </div>
  )
}

export default function FeedsPage() {
  return <FeedsIndexView />
}
