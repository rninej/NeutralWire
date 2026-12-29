import type { ReactNode } from 'react'
import { GoatCounterScript } from '@/components/goatcounter-script'

export default function OutletLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <GoatCounterScript />
    </>
  )
}
