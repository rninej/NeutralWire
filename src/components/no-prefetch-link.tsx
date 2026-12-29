'use client'

import type { ComponentProps } from 'react'
import NextLink from 'next/dist/client/link'

type NextLinkProps = ComponentProps<typeof NextLink>

/**
 * Static export has no RSC payload files, so router prefetch requests would
 * return 404. Default every app link to prefetch={false}; callers can still
 * pass prefetch={true} if the prefetch path is available again later.
 */
export default function Link({ prefetch, ...props }: NextLinkProps) {
  return <NextLink prefetch={prefetch ?? false} {...props} />
}

export { useLinkStatus } from 'next/dist/client/link'
