/**
 * site-jsonld.ts — schema.org NewsMediaOrganization for the whole site.
 * Pure helper so the layout and unit tests use the same output.
 */
import { SITE_URL, SITE_NAME, SITE_LOGO_URL, SITE_DESCRIPTION } from './site'

export const SITE_ORGANIZATION_ID = `${SITE_URL}/#organization`

export function buildSiteOrganizationJsonLd(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'NewsMediaOrganization',
    '@id': SITE_ORGANIZATION_ID,
    name: SITE_NAME,
    url: `${SITE_URL}/`,
    logo: {
      '@type': 'ImageObject',
      url: SITE_LOGO_URL,
      width: 512,
      height: 512,
    },
    description: SITE_DESCRIPTION,
    foundingDate: '2026',
    founder: { '@type': 'Person', name: 'Arnav Jain' },
    publishingPrinciples: `${SITE_URL}/method`,
    sameAs: [
      'https://github.com/rninej/NeutralWire',
      'https://huggingface.co/datasets/neutralwire/neutralwire-open-data',
    ],
  }
}

export function serializeSiteOrganizationJsonLd(): string {
  // Escape "<" so the payload can never close its own <script> tag.
  return JSON.stringify(buildSiteOrganizationJsonLd()).replace(/</g, '\\u003c')
}
