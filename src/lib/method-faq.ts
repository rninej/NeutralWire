/**
 * FAQ content and FAQPage JSON-LD for /method.
 * Kept in a pure module so the page and tests share one source of truth.
 */

export interface MethodFaqItem {
  question: string
  answer: string
}

export const METHOD_FAQ_ITEMS: MethodFaqItem[] = [
  {
    question: 'How does NeutralWire count a left, centre and right split?',
    answer:
      'For each story, count one mention for each lean present among its outlets. The share for a lean is its mentions divided by all mentions, times 100.',
  },
  {
    question: 'Why do the three shares always add to 100?',
    answer:
      'All three shares divide by the same total mentions. We round down and give the leftover points to the largest fractions, so the rounded shares always add to exactly 100.',
  },
  {
    question: 'Does a lean label say a story is true or false?',
    answer:
      'No. A label describes an outlet’s general editorial stance. It is an editorial judgement, not a fact, and it says nothing about whether a story is true.',
  },
  {
    question: 'Which stories are left out of a split?',
    answer:
      'Stories with no lean label among their outlets are left out. They add no mentions and do not change any share.',
  },
]

export function buildMethodFaqJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: METHOD_FAQ_ITEMS.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  }
}

export function serializeMethodFaqJsonLd(): string {
  return JSON.stringify(buildMethodFaqJsonLd()).replace(/</g, '\\u003c')
}
