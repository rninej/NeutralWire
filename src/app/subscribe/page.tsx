import type { Metadata } from 'next'
import { SubscribePage } from '@/components/subscribe-page'

// Fully static page: no per-request data, so build-time HTML is served from
// the CDN without running a server function or ISR regeneration.

export const metadata: Metadata = {
  title: 'NeutralWire — completely free',
  description:
    'NeutralWire is free: every story, all subtopics, the full archive, the AI email newsletter, themes, export and the feed API. No plans, no payments.',
}

export default function Page() {
  return <SubscribePage />
}
