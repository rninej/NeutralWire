import Link from 'next/link'
import type { HubLean, HubLeanSplit, HubOutlet, HubStory } from '@/lib/hubs-data'

export const HUB_LEAN_ROWS: { leaning: HubLean; label: string; bar: string; text: string }[] = [
  { leaning: 'left', label: 'Left', bar: 'bg-blue-500', text: 'text-blue-600 dark:text-blue-400' },
  { leaning: 'center', label: 'Centre', bar: 'bg-zinc-500', text: 'text-zinc-600 dark:text-zinc-400' },
  { leaning: 'right', label: 'Right', bar: 'bg-red-500', text: 'text-red-600 dark:text-red-400' },
]

export function formatHubDate(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return 'Date not in this snapshot'
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) return 'Date not in this snapshot'
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export function LeanSplit({ split, storyCount }: { split: HubLeanSplit; storyCount: number }) {
  return (
    <section
      data-hub-lean-split
      data-lean-left={split.counts.left}
      data-lean-center={split.counts.center}
      data-lean-right={split.counts.right}
      data-lean-total={split.total}
      data-split-check
      data-split-total={split.total}
      data-split-left-percent={split.percents.left}
      data-split-center-percent={split.percents.center}
      data-split-right-percent={split.percents.right}
      aria-labelledby="hub-lean-split-heading"
      className="mb-8"
    >
      <h2 id="hub-lean-split-heading" className="mb-1 text-lg font-bold">
        Left, centre and right split
      </h2>
      <p className="mb-2 text-xs leading-relaxed text-muted-foreground">
        Share of {split.total} story-lean mentions from {storyCount}{' '}
        {storyCount === 1 ? 'story' : 'stories'}. Each story adds one mention
        for each lean present among its outlets. Stories with no lean label are
        left out. Shares add to 100 after rounding.
      </p>
      <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
        <Link href="/method" className="font-semibold underline underline-offset-2">
          How we count
        </Link>
      </p>
      <div className="space-y-3">
        {HUB_LEAN_ROWS.map((row) => {
          const count = split.counts[row.leaning]
          const percent = split.percents[row.leaning]
          return (
            <div
              key={row.leaning}
              data-hub-lean={row.leaning}
              data-lean-stories={count}
              data-lean-percent={percent}
            >
              <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span className={`font-semibold ${row.text}`}>{row.label}</span>
                <span className="text-xs text-muted-foreground">
                  <strong className="font-semibold text-foreground">{percent}%</strong>{' '}
                  of mentions ({count} of {split.total})
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                <div className={`h-full rounded-full ${row.bar}`} style={{ width: `${percent}%` }} />
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

export function OutletsByLean({
  outlets,
  heading,
  note,
}: {
  outlets: HubOutlet[]
  heading: string
  note: string
}) {
  return (
    <section data-hub-outlets aria-labelledby="hub-outlets-heading" className="mb-8">
      <h2 id="hub-outlets-heading" className="mb-1 text-lg font-bold">
        {heading}
      </h2>
      <p className="mb-3 text-xs leading-relaxed text-muted-foreground">{note}</p>
      <div className="space-y-5">
        {HUB_LEAN_ROWS.map((row) => {
          const list = outlets
            .filter((outlet) => outlet.leaning === row.leaning)
            .sort((a, b) => {
              if (a.storyCount !== b.storyCount) return b.storyCount - a.storyCount
              return a.name.localeCompare(b.name)
            })
          return (
            <div key={row.leaning} data-hub-outlet-lean={row.leaning}>
              <h3 className={`mb-2 flex items-center gap-2 text-sm font-bold ${row.text}`}>
                <span className={`h-2 w-2 rounded-full ${row.bar}`} aria-hidden />
                {row.label} ({list.length})
              </h3>
              {list.length === 0 ? (
                <p className="rounded-xl border border-border bg-muted/20 p-3 text-sm text-muted-foreground">
                  No outlets in this lean.
                </p>
              ) : (
                <ul className="divide-y divide-border rounded-xl border border-border text-sm">
                  {list.map((outlet) => (
                    <li
                      key={outlet.id}
                      data-hub-outlet={outlet.slug}
                      data-outlet-story-count={outlet.storyCount}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                    >
                      <Link href={`/outlet/${outlet.slug}`} className="font-semibold hover:underline">
                        {outlet.name}
                      </Link>
                      <span className="whitespace-nowrap rounded-md bg-muted/60 px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                        {outlet.storyCount} {outlet.storyCount === 1 ? 'story' : 'stories'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

export function HubStoryList({
  stories,
  kind,
  heading,
  note,
  emptyText,
}: {
  stories: HubStory[]
  kind: 'widest' | 'latest'
  heading: string
  note: string
  emptyText: string
}) {
  const attr = kind === 'widest' ? 'data-hub-widest-stories' : 'data-hub-latest-stories'
  return (
    <section {...{ [attr]: '' }} aria-labelledby={`hub-${kind}-heading`} className="mb-8">
      <h2 id={`hub-${kind}-heading`} className="mb-1 text-lg font-bold">
        {heading}
      </h2>
      <p className="mb-3 text-xs leading-relaxed text-muted-foreground">{note}</p>
      {stories.length === 0 ? (
        <p className="rounded-xl border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
          {emptyText}
        </p>
      ) : (
        <ol className="divide-y divide-border rounded-xl border border-border">
          {stories.map((story) => (
            <li key={story.id} data-hub-story={story.id} className="px-4 py-3">
              <Link
                href={`/story/${encodeURIComponent(story.id)}`}
                className="text-sm font-semibold leading-snug hover:underline"
              >
                {story.title}
              </Link>
              <p className="mt-1 text-xs text-muted-foreground">
                {formatHubDate(story.latestSeen)} · {story.outletCount}{' '}
                {story.outletCount === 1 ? 'outlet' : 'outlets'}
                {kind === 'widest'
                  ? ` (${story.counts.left} left, ${story.counts.center} centre, ${story.counts.right} right)`
                  : ''}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
