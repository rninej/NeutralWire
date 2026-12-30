import type { Metadata } from 'next'
import Link from '@/components/no-prefetch-link'
import { ArrowLeft, Calculator, Layers, Scale } from 'lucide-react'
import { readHubCatalog, type HubBase } from '@/lib/hubs-data'
import { splitPercentages } from '@/lib/lean-split.mjs'
import { SITE_NAME } from '@/lib/site'
import { METHOD_FAQ_ITEMS, serializeMethodFaqJsonLd } from '@/lib/method-faq'

export const dynamic = 'force-static'
export const revalidate = false

export const metadata: Metadata = {
  title: `How we count lean splits — ${SITE_NAME}`,
  description:
    'How NeutralWire counts left, centre and right shares: one story-lean mention per lean present among a story’s outlets, rounded so the three shares always add to 100.',
  alternates: { canonical: '/method' },
  openGraph: {
    title: 'How we count lean splits',
    description:
      'One plain rule for every left, centre and right split on NeutralWire, with a worked example and what is counted and left out.',
    type: 'article',
    url: '/method',
    siteName: SITE_NAME,
  },
}

const number = (value: number) => value.toLocaleString('en-GB')

function P({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-3 text-sm leading-relaxed text-muted-foreground">{children}</p>
  )
}

function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-3 mt-10 text-lg font-bold">{children}</h2>
}

function pickExampleHub(): (HubBase & { name: string }) | null {
  const catalog = readHubCatalog()
  const uk = catalog.countries.find((hub) => hub.slug === 'uk')
  const countries = [...catalog.countries].sort(
    (a, b) => b.leanSplit.total - a.leanSplit.total,
  )
  const candidate = uk && uk.leanSplit.total > 0 ? uk : countries[0]
  return candidate && candidate.leanSplit.total > 0 ? candidate : null
}

export default function MethodPage() {
  const example = pickExampleHub()
  const counts = example?.leanSplit.counts ?? { left: 0, center: 0, right: 0 }
  const percents = splitPercentages(counts)
  const total = counts.left + counts.center + counts.right
  const raw = (count: number) =>
    total > 0 ? ((count / total) * 100).toFixed(1) : '0.0'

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
        How we count lean splits
      </h1>
      <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
        Every left, centre and right split on NeutralWire uses one rule. The
        three shares always add to 100 after rounding.
      </p>

      <H2>The rule in plain words</H2>
      <P>
        Each outlet has one lean label: left, centre or right. Labels describe
        an outlet&apos;s general editorial stance, not the truth of a story.
      </P>
      <P>
        A <strong className="font-semibold text-foreground">story-lean mention</strong>{' '}
        is one count for one story and one lean. For each story, look at the
        leans present among its outlets. Add one mention for each lean present.
        A story with a left outlet and a centre outlet adds one left mention and
        one centre mention. Two left outlets on the same story still add only
        one left mention, because the mention counts the lean, not the outlet.
      </P>
      <P>
        Add those mentions across all stories in the group. Each share is the
        mentions for that lean divided by the total number of mentions:
      </P>
      <p className="mb-3 rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm font-semibold">
        share = mentions for one lean ÷ total mentions × 100
      </p>
      <P>
        Because each share divides by the same total mentions, the three exact
        shares add to 100.
      </P>

      <H2>Rounding so the numbers always add to 100</H2>
      <P>
        We show whole numbers. We do not round each share on its own, because
        that can add to 99 or 101. Instead we round every share down, then give
        the leftover points to the shares with the largest fractions. If two
        fractions are equal, the share with the larger count goes first, then
        left, centre, right order. The three rounded shares always add to
        exactly 100 when there is at least one mention.
      </P>

      <H2>Worked example with real numbers</H2>
      {example ? (
        <div
          data-method-example
          className="mb-3 rounded-xl border border-border bg-muted/30 p-4 text-sm leading-relaxed"
        >
          <p className="mb-2 font-semibold">
            {example.name} country hub — {number(example.storyCount)}{' '}
            {example.storyCount === 1 ? 'story' : 'stories'}
          </p>
          <p className="mb-2 text-muted-foreground">
            Stories in this hub add {number(counts.left)} left mentions,{' '}
            {number(counts.center)} centre mentions and {number(counts.right)}{' '}
            right mentions. Total mentions: {number(counts.left)} +{' '}
            {number(counts.center)} + {number(counts.right)} ={' '}
            <strong className="font-semibold text-foreground">
              {number(total)}
            </strong>
            .
          </p>
          <ul className="mb-2 space-y-1">
            <li>
              Left: {number(counts.left)} ÷ {number(total)} × 100 ={' '}
              {raw(counts.left)}% →{' '}
              <strong className="font-semibold text-foreground">
                {percents.left}%
              </strong>
            </li>
            <li>
              Centre: {number(counts.center)} ÷ {number(total)} × 100 ={' '}
              {raw(counts.center)}% →{' '}
              <strong className="font-semibold text-foreground">
                {percents.center}%
              </strong>
            </li>
            <li>
              Right: {number(counts.right)} ÷ {number(total)} × 100 ={' '}
              {raw(counts.right)}% →{' '}
              <strong className="font-semibold text-foreground">
                {percents.right}%
              </strong>
            </li>
          </ul>
          <p>
            Rounded shares: {percents.left}% + {percents.center}% +{' '}
            {percents.right}% ={' '}
            <strong className="font-semibold text-foreground">
              {percents.left + percents.center + percents.right}%
            </strong>
            .
          </p>
        </div>
      ) : (
        <div
          data-method-example
          className="mb-3 rounded-xl border border-border bg-muted/30 p-4 text-sm leading-relaxed text-muted-foreground"
        >
          Example: 3 left mentions, 4 centre mentions and 2 right mentions make
          9 mentions. 3/9 = 33.3% → 33%, 4/9 = 44.4% → 44%, 2/9 = 22.2% → 23%.
          33 + 44 + 23 = 100%.
        </div>
      )}

      <H2>What is counted and what is left out</H2>
      <P>
        <strong className="font-semibold text-foreground">Counted:</strong> each
        story in the group that has at least one outlet with a lean label. The
        story adds one mention for each lean present among its outlets.
      </P>
      <P>
        <strong className="font-semibold text-foreground">Left out:</strong>{' '}
        stories with no lean label among their outlets are left out of the
        split. They add no mentions and do not change any share. They still
        appear in story counts, story lists and feeds. Extra outlets in a lean
        that is already present do not add extra mentions, and outlets with no
        lean label are left out.
      </P>
      <P>
        The split is a count of coverage, not a judgement about what is true or
        which outlet is right.
      </P>

      <H2>Where this rule is used</H2>
      <P>
        This rule applies to the{' '}
        <Link href="/countries" className="underline">
          country hubs
        </Link>
        ,{' '}
        <Link href="/topics" className="underline">
          topic hubs
        </Link>
        ,{' '}
        <Link href="/reports" className="underline">
          daily reports
        </Link>
        ,{' '}
        <Link href="/outlets" className="underline">
          outlet pages
        </Link>{' '}
        (partner-lean mentions), the top bar on the{' '}
        <Link href="/media-bias-chart" className="underline">
          media bias chart
        </Link>{' '}
        and the split shown on each story page. A single story&apos;s bar shows
        the share of outlets on that story in each lean, using the same rounding
        rule so those three numbers also add to 100.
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
          <Layers className="mt-0.5 h-5 w-5 shrink-0 text-foreground/70" aria-hidden />
          Common questions
        </h2>
        <div className="space-y-4">
          {METHOD_FAQ_ITEMS.map((item) => (
            <div key={item.question} data-faq-item>
              <h3 className="text-sm font-bold">{item.question}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {item.answer}
              </p>
            </div>
          ))}
        </div>
      </section>

      <div className="mt-8 flex flex-wrap gap-3 text-sm">
        <Link
          href="/countries"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Browse by country
        </Link>
        <Link
          href="/topics"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Browse by topic
        </Link>
        <Link
          href="/reports"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Daily reports
        </Link>
        <Link
          href="/cite"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          How to cite
        </Link>
        <Link
          href="/"
          className="rounded-md bg-primary px-3 py-2 font-semibold text-primary-foreground hover:opacity-90"
        >
          Open today&apos;s stories
        </Link>
      </div>

      <div className="mt-10 flex items-start gap-3 rounded-xl border border-border bg-muted/20 p-4 text-xs leading-relaxed text-muted-foreground">
        <Scale className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>
          <Calculator className="mr-1 inline h-3.5 w-3.5" aria-hidden />
          Every split on the site is checked at build time to make sure its
          rounded shares add to 100.
        </span>
      </div>

      <script
        type="application/ld+json"
        data-faq-jsonld=""
        dangerouslySetInnerHTML={{ __html: serializeMethodFaqJsonLd() }}
      />
    </div>
  )
}
