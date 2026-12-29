/**
 * FAQ content and FAQPage JSON-LD for /free-ground-news-alternative.
 * Kept in a pure module so the page and tests share one source of truth.
 */

export interface FaqItem {
  question: string
  answer: string
}

export const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'Is it free?',
    answer:
      'Yes. Reading NeutralWire costs nothing. There are no paid plans, ads or paywalls.',
  },
  {
    question: 'Do I need an account?',
    answer:
      'No. You can read every story without an account. An optional account only syncs settings.',
  },
  {
    question: 'Where does the data come from?',
    answer:
      'Headlines, links and snippets come from public RSS feeds and other public news sources. NeutralWire groups the stories and sets the outlet labels, and publishes the result as open data.',
  },
  {
    question: 'Can I embed it on my site?',
    answer:
      'Yes. The embed page gives you an iframe snippet for any story. Each embed shows the left, centre and right outlet split and links back to NeutralWire.',
  },
  {
    question: 'Is there a Firefox extension?',
    answer:
      'Yes, but the Firefox Add-ons listing is still in Mozilla review. Until it is approved, you can load the extension files by hand from the extension page.',
  },
  {
    question: 'How does NeutralWire label left, centre and right?',
    answer:
      'Each outlet gets one label: left, centre or right. The label describes the outlet’s general editorial stance, not the facts of a single story.',
  },
]

export function buildFaqJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ_ITEMS.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  }
}

export function serializeFaqJsonLd(): string {
  return JSON.stringify(buildFaqJsonLd()).replace(/</g, '\\u003c')
}
