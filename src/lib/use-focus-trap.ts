'use client'

import * as React from 'react'

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

/**
 * Keep keyboard focus inside an open dialog or menu. Move focus in on open,
 * cycle Tab/Shift+Tab inside it, and restore the previous focus on close.
 */
export function useFocusTrap(ref: React.RefObject<HTMLElement | null>, active = true) {
  React.useEffect(() => {
    if (!active) return
    const root = ref.current
    if (!root) return
    const previous = document.activeElement as HTMLElement | null
    const getFocusable = () =>
      Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) =>
          el.getClientRects().length > 0 &&
          !el.hasAttribute('disabled') &&
          el.getAttribute('aria-hidden') !== 'true',
      )
    if (!root.hasAttribute('tabindex')) root.setAttribute('tabindex', '-1')
    if (!root.contains(document.activeElement)) {
      const first = root.querySelector<HTMLElement>('[data-autofocus]') || getFocusable()[0] || root
      first.focus({ preventScroll: true })
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const list = getFocusable()
      if (list.length === 0) {
        e.preventDefault()
        root.focus({ preventScroll: true })
        return
      }
      const first = list[0]
      const last = list[list.length - 1]
      const current = document.activeElement
      if (e.shiftKey) {
        if (current === first || current === root || !root.contains(current)) {
          e.preventDefault()
          last.focus({ preventScroll: true })
        }
      } else if (current === last || current === root || !root.contains(current)) {
        e.preventDefault()
        first.focus({ preventScroll: true })
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      if (previous && previous.isConnected && typeof previous.focus === 'function') {
        previous.focus({ preventScroll: true })
      }
    }
  }, [ref, active])
}
