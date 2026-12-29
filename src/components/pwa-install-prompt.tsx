'use client'

import * as React from 'react'
import { Download, X } from 'lucide-react'

// Small inline "Add to home screen" hint — mobile only, remembered in
// localStorage, never a popup or overlay. Mounted on the home page.
const DISMISS_KEY = 'neutralwire:add-to-home-dismissed'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function PwaInstallPrompt(_props: { popupSystem?: string } = {}) {
  const [visible, setVisible] = React.useState(false)
  const [deferredPrompt, setDeferredPrompt] =
    React.useState<BeforeInstallPromptEvent | null>(null)

  React.useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      if (localStorage.getItem(DISMISS_KEY) === '1') return
      if (window.matchMedia('(display-mode: standalone)').matches) return
      if (
        (window.navigator as Navigator & { standalone?: boolean })
          .standalone === true
      ) {
        return
      }
      // Show only on phone-width viewports, never on desktop.
      if (!window.matchMedia('(max-width: 767px)').matches) return
    } catch {
      return
    }
    setVisible(true)

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt)
    return () =>
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt)
  }, [])

  const dismiss = () => {
    setVisible(false)
    try {
      localStorage.setItem(DISMISS_KEY, '1')
    } catch {}
  }

  const add = async () => {
    const prompt = deferredPrompt
    if (!prompt) return
    try {
      await prompt.prompt()
      await prompt.userChoice
    } catch {}
    setDeferredPrompt(null)
    dismiss()
  }

  if (!visible) return null

  return (
    <div
      role="note"
      className="mx-auto mb-4 mt-2 flex max-w-sm items-center justify-between gap-3 rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-xs text-muted-foreground md:hidden"
    >
      <span className="min-w-0 flex-1 leading-relaxed">
        {deferredPrompt
          ? 'Add NeutralWire to your home screen for quick, offline reading.'
          : 'Add NeutralWire to your home screen: open your browser menu and tap “Add to Home screen”.'}
      </span>
      {deferredPrompt && (
        <button
          type="button"
          onClick={add}
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border/70 bg-background px-2 py-1 font-medium text-foreground hover:bg-muted"
        >
          <Download className="h-3 w-3" aria-hidden="true" />
          Add
        </button>
      )}
      <button
        type="button"
        onClick={dismiss}
        className="shrink-0 rounded p-1 text-muted-foreground hover:text-foreground"
        aria-label="Dismiss add to home screen hint"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  )
}
