/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import ExtensionPage, { metadata } from '../src/app/extension/page'
import manifest from '../extension/manifest.json'
import { buildSitemapEntries } from '../src/lib/sitemap-entries'

const VERSION = manifest.version
const XPI = `/extension/neutralwire-left-centre-right-${VERSION}.xpi`
const ZIP = `/extension/neutralwire-left-centre-right-${VERSION}.zip`

describe('/extension page', () => {
  const html = renderToStaticMarkup(<ExtensionPage />)

  test('is a page component with noindex metadata and a canonical URL', () => {
    expect(typeof ExtensionPage).toBe('function')
    expect(metadata.alternates?.canonical).toBe('/extension')
    expect(metadata.robots).toMatchObject({ index: false, follow: true })
    expect(String(metadata.description)).toContain('free, open source and needs no account')
  })

  test('says what it does and that it is free, open source and needs no account', () => {
    expect(html).toContain(
      'The NeutralWire browser extension shows how left, centre and right outlets cover the same story while you read any news article.',
    )
    expect(html).toContain('It is free, open source and needs no account.')
  })

  test('mentions the store path and the tester path', () => {
    expect(html).toContain('In review at Mozilla. When it is approved, install from')
    expect(html).toContain('addons.mozilla.org')
    expect(html).toContain('Firefox: download the')
    expect(html).toContain('open')
    expect(html).toContain('about:debugging')
    expect(html).toContain('This Firefox')
    expect(html).toContain('Load Temporary Add-on')
    expect(html).toContain(
      'Firefox stable does not allow permanent installs of unlisted add-ons, so this lasts until you close the browser.',
    )
  })

  test('mentions the Chrome and Edge path and links both download files', () => {
    expect(html).toContain('chrome://extensions')
    expect(html).toContain('Developer mode')
    expect(html).toContain('Load unpacked')
    expect(html).toContain('pick the folder')
    expect(html).toContain(`href="${XPI}"`)
    expect(html).toContain(`href="${ZIP}"`)
  })

  test('keeps the extension page and packages out of the sitemap', () => {
    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: ['top'],
      stories: [{ id: 's1' }],
    })
    const urls = entries.map((e) => e.url)
    expect(urls).not.toContain('https://neutralwire.org/extension')
    expect(urls.some((u) => u.endsWith('.xpi') || u.endsWith('.zip'))).toBe(false)
  })
})

describe('build extension packages script', () => {
  const script = fs.readFileSync(path.join(process.cwd(), 'scripts', 'build-extension-packages.mjs'), 'utf8')

  test('reads the manifest version and writes both files to public/extension', () => {
    expect(script).toContain("path.join(SRC, 'manifest.json')")
    expect(script).toContain("path.join(ROOT, 'public', 'extension')")
    expect(script).toContain('.xpi')
    expect(script).toContain('.zip')
  })
})
