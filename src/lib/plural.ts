import { plural as corePlural } from './plural.mjs'

/** Return "1 outlet" / "2 outlets" (or another noun) for a count. */
export function plural(count: number, singular: string, pluralWord?: string): string {
  return corePlural(count, singular, pluralWord) as string
}
