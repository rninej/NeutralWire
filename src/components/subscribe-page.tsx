import Link from '@/components/no-prefetch-link'
import { ArrowLeft, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'

/**
 * /subscribe — kept as a simple landing page for old links.
 * NeutralWire is completely free: no plans, no payments, no subscriptions.
 */
export function SubscribePage() {
  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-2 px-4">
          <Button variant="ghost" size="sm" asChild className="gap-1.5">
            <Link href="/">
              <ArrowLeft className="h-4 w-4" />
              Back to your feed
            </Link>
          </Button>
          <div className="ml-auto flex items-center gap-1.5 text-sm font-bold text-emerald-600 dark:text-emerald-400">
            <Sparkles className="h-4 w-4" />
            Free
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 pb-16 pt-10 text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/10 ring-1 ring-emerald-500/30">
          <Sparkles className="h-8 w-8 text-emerald-500" />
        </div>
        <h1 className="text-2xl font-extrabold leading-tight sm:text-3xl">
          NeutralWire is completely free
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
          Every feature is unlocked for everyone: all subtopics, the full archive, the AI email
          newsletter, gradient themes, personal flags, story export and the feed API. No account
          is required, and there is nothing to pay for.
        </p>
        <Button size="lg" className="mt-6 h-12 rounded-full px-8 text-sm font-bold" asChild>
          <Link href="/">Back to your feed</Link>
        </Button>
      </main>
    </div>
  )
}
