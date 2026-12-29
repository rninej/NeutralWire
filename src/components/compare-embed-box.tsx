import type { ComparePair } from '@/lib/compare-pages'
import { buildCompareEmbedSnippet } from '@/lib/compare-embed'

/**
 * Small "Put this on your site" block for compare pages.
 * The snippet is plain selectable text; there is no client script.
 */
export function CompareEmbedBox({ pair }: { pair: Pick<ComparePair, 'key' | 'a' | 'b'> }) {
  const snippet = buildCompareEmbedSnippet(pair)
  if (!snippet) return null
  return (
    <section
      data-compare-embed-promo
      data-compare-embed-key={pair.key}
      aria-labelledby="compare-embed-promo-heading"
      className="mt-8 rounded-2xl border border-border bg-card/40 p-5"
    >
      <h2 id="compare-embed-promo-heading" className="mb-1 text-lg font-bold">
        Put this on your site
      </h2>
      <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
        Paste this iframe snippet to show {pair.a.name} vs {pair.b.name} on your
        blog, newsletter or newsroom page. It is free, sets no cookies and has
        no tracking.{' '}
        <a href="/embed/docs" className="underline">
          Embed docs
        </a>
      </p>
      <pre className="max-w-full overflow-x-auto rounded-md border border-border bg-muted/50 px-3 py-2 text-xs">
        <code
          data-compare-embed-snippet={pair.key}
          className="block whitespace-pre-wrap break-words sm:whitespace-pre sm:break-normal"
        >
          {snippet}
        </code>
      </pre>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
        Select and copy the code above. The block is 400 px wide and 320 px tall,
        and it shrinks to fit narrow screens.
      </p>
    </section>
  )
}
