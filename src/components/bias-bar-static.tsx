import { cn } from '@/lib/utils'
import { plural } from '@/lib/plural'
import { splitPercentages } from '@/lib/lean-split.mjs'

interface StaticBiasBarProps {
  left: number
  center: number
  right: number
  showLabels?: boolean
  className?: string
}

/**
 * Server-rendered bias bar with final widths in the HTML.
 * Used by static story pages so the bar is visible without JavaScript and
 * without pulling framer-motion into the page.
 */
export function StaticBiasBar({
  left,
  center,
  right,
  showLabels = true,
  className,
}: StaticBiasBarProps) {
  const total = left + center + right
  const percents = splitPercentages({ left, center, right })
  const lPct = percents.left
  const cPct = percents.center
  const rPct = percents.right

  const segs = [
    { pct: lPct, count: left, fill: 'bg-blue-500', title: `Left: ${lPct}% (${plural(left, 'source')})` },
    { pct: cPct, count: center, fill: 'bg-zinc-500', title: `Center: ${cPct}% (${plural(center, 'source')})` },
    { pct: rPct, count: right, fill: 'bg-red-500', title: `Right: ${rPct}% (${plural(right, 'source')})` },
  ]
  const firstIdx = segs.findIndex((s) => s.pct > 0)
  const lastIdx = segs.reduce((acc, s, i) => (s.pct > 0 ? i : acc), -1)

  return (
    <div
      className={cn('w-full', className)}
      data-split-check
      data-split-total={total}
      data-split-left-percent={lPct}
      data-split-center-percent={cPct}
      data-split-right-percent={rPct}
    >
      {showLabels ? (
        <div
          className="flex h-3.5 w-full rounded-full bg-muted"
          role="img"
          aria-label={`Coverage: ${lPct}% left, ${cPct}% center, ${rPct}% right`}
        >
          {segs.map((s, i) => {
            if (s.pct <= 0) return null
            const isFirst = i === firstIdx
            const isLast = i === lastIdx
            return (
              <div
                key={i}
                className={cn(
                  'relative flex items-center justify-center',
                  s.fill,
                  isFirst && 'rounded-l-full',
                  isLast && 'rounded-r-full',
                  isFirst && s.pct < 6 && 'justify-start pl-[3px]',
                  isLast && s.pct < 6 && 'justify-end pr-[3px]',
                )}
                style={{ width: `${s.pct}%` }}
                title={s.title}
              >
                <span className="pointer-events-none whitespace-nowrap text-[8px] font-bold leading-none text-white">
                  {s.pct}%
                </span>
              </div>
            )
          })}
        </div>
      ) : (
        <div
          className="flex h-2 w-full overflow-hidden rounded-full bg-muted"
          role="img"
          aria-label={`Coverage: ${lPct}% left, ${cPct}% center, ${rPct}% right`}
        >
          {segs.map((s, i) => {
            if (s.pct <= 0) return null
            return (
              <div
                key={i}
                className={s.fill}
                style={{ width: `${s.pct}%` }}
                title={s.title}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}
