'use client'

import { forwardRef } from 'react'
import type { AnchorHTMLAttributes, ReactNode } from 'react'

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  href: string
  children?: ReactNode
  // Next Link routing props are accepted but not used: the static export
  // has no RSC payload files, so every link is a normal full-page anchor.
  prefetch?: boolean | null | 'auto'
  replace?: boolean
  scroll?: boolean
  shallow?: boolean
  passHref?: boolean
  legacyBehavior?: boolean
  locale?: string | false
  as?: string
  onNavigate?: (event: { preventDefault: () => void }) => void
}

/**
 * Static export replacement for next/link. It renders a plain anchor, so the
 * browser never sends RSC prefetch requests for files that do not exist.
 */
const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link(
  {
    prefetch: _prefetch,
    replace: _replace,
    scroll: _scroll,
    shallow: _shallow,
    passHref: _passHref,
    legacyBehavior: _legacyBehavior,
    locale: _locale,
    as: _as,
    onNavigate: _onNavigate,
    ...props
  },
  ref,
) {
  return <a ref={ref} {...props} />
})

export default Link

export function useLinkStatus() {
  return { pending: false }
}
