import { TrendingUp } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { SummarySkeleton } from '@/components/summary-skeleton'
import { parseSummarySections } from '@/lib/summary-sections'

interface StorySummaryStaticProps {
  initialSummary: string
}

/**
 * Server-rendered Neutral Summary card for static story pages.
 * Shows the stored summary in the raw HTML with no client JS required.
 */
export function StorySummaryStatic({ initialSummary }: StorySummaryStaticProps) {
  const sections = parseSummarySections(initialSummary)

  return (
    <Card className="mt-6 gap-0 p-5 md:p-6">
      <div className="mb-3 flex items-center gap-2">
        <TrendingUp className="h-5 w-5 text-muted-foreground" />
        <h2 className="text-base font-bold">Neutral Summary</h2>
      </div>

      {sections.length === 0 ? (
        <SummarySkeleton />
      ) : (
        <div className="space-y-4 text-base leading-relaxed text-foreground/90 md:text-[17px] md:leading-[1.7]">
          {sections.map((s, i) => renderSection(s, i))}
        </div>
      )}
    </Card>
  )
}

function renderSection(
  s: { kind: 'heading' | 'paragraph'; heading?: string; segments: Array<{ text: string; bold: boolean }> },
  i: number,
) {
  if (s.kind === 'heading') {
    return (
      <h3
        key={i}
        className={`text-lg font-bold text-foreground mb-1 ${i > 0 ? 'mt-5' : ''}`}
      >
        {s.heading}
      </h3>
    )
  }
  return (
    <p key={i}>
      {s.segments.map((seg, j) =>
        seg.bold ? (
          <strong key={j} className="font-bold text-foreground">
            {seg.text}
          </strong>
        ) : (
          <span key={j}>{seg.text}</span>
        ),
      )}
    </p>
  )
}
