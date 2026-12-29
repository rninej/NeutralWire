/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import ExtensionPage, { metadata } from '../src/app/extension/page'
import manifest from '../extension/manifest.json'
import { buildSitemapEntries } from '../src/lib/sitemap-entries'
import {
  extensionPackagePaths,
  verifyExtensionExportAssets,
} from '../scripts/extension-assets.mjs'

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

  test('says review is still pending and the download is for testers', () => {
    expect(html).toContain('Mozilla review is still pending. This download is for testers.')
    expect(html).toContain('Firefox blocks unsigned add-ons by default.')
    expect(String(metadata.description)).toContain('Mozilla review is still pending')
    expect(String(metadata.description)).toContain('testers')
  })

  test('mentions the store path and both tester paths for Firefox', () => {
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
    expect(html).toContain('use a Firefox build that allows unsigned add-ons')
    expect(html).toContain('about:addons')
    expect(html).toContain('Install Add-on From File')
  })

  test('gives three steps for Chrome and Edge and links both download files', () => {
    expect(html).toContain('chrome://extensions')
    expect(html).toContain('edge://extensions')
    expect(html).toContain('Developer mode')
    expect(html).toContain('Load unpacked')
    expect(html).toContain('pick the folder')
    expect(html).toContain(`href="${XPI}"`)
    expect(html).toContain(`href="${ZIP}"`)
    const chromeSection = html.split('Option 3: run it in Chrome and Edge')[1] ?? ''
    const orderedList = chromeSection.match(/<ol[^>]*>([\s\S]*?)<\/ol>/)?.[1] ?? ''
    expect((orderedList.match(/<li>/g) ?? []).length).toBe(3)
    expect(orderedList).toContain('unzip it to a folder')
    expect(orderedList).toContain('Developer mode')
    expect(orderedList).toContain('Load unpacked')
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

  test('disallows /extension/ in robots.txt so the files are not indexed', () => {
    const robots = fs.readFileSync(path.join(process.cwd(), 'public', 'robots.txt'), 'utf8')
    expect(robots).toContain('Disallow: /extension/')
    expect(robots).toContain('User-agent: *\nAllow: /\nDisallow: /extension/')
    expect(robots).toContain('User-agent: Googlebot\nAllow: /\nDisallow: /extension/')
    expect(robots).toContain('User-agent: Bingbot\nAllow: /\nDisallow: /extension/')
    expect(metadata.robots).toMatchObject({ index: false, noarchive: true })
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

describe('self-hosted extension package paths', () => {
  test('the xpi and zip paths carry the manifest version', () => {
    expect(extensionPackagePaths(VERSION)).toEqual({ version: VERSION, xpi: XPI, zip: ZIP })
    expect(XPI).toBe('/extension/neutralwire-left-centre-right-1.0.0.xpi')
    expect(ZIP).toBe('/extension/neutralwire-left-centre-right-1.0.0.zip')
  })

  test('rejects a version that is not a plain version number', () => {
    expect(() => extensionPackagePaths('../bad')).toThrow()
  })

  test('verifies both files exist and are non-empty in the export', () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'nw-extension-'))
    try {
      fs.mkdirSync(path.join(out, 'extension'), { recursive: true })
      fs.writeFileSync(path.join(out, XPI.slice(1)), Buffer.from('PK\x03\x04xpi'))
      fs.writeFileSync(path.join(out, ZIP.slice(1)), Buffer.from('PK\x03\x04zip'))
      expect(verifyExtensionExportAssets(out, VERSION)).toEqual({
        checked: 2,
        files: [XPI, ZIP],
        version: VERSION,
      })

      fs.writeFileSync(path.join(out, ZIP.slice(1)), '')
      expect(() => verifyExtensionExportAssets(out, VERSION)).toThrow(/empty/)

      fs.rmSync(path.join(out, XPI.slice(1)))
      expect(() => verifyExtensionExportAssets(out, VERSION)).toThrow(/missing/)
    } finally {
      fs.rmSync(out, { recursive: true, force: true })
    }
  })

  test('the Pages build verifies both extension files in out/', () => {
    const buildScript = fs.readFileSync(path.join(process.cwd(), 'scripts', 'build-static-pages.mjs'), 'utf8')
    expect(buildScript).toContain('verifyExtensionExportAssets(OUT')
  })
})
