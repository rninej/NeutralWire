/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const PUBLIC = path.join(ROOT, 'public')
const OUT = path.join(ROOT, 'out')

function readPngSize(filePath: string) {
  const bytes = fs.readFileSync(filePath)
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  }
}

describe('PWA manifest and service worker', () => {
  const manifestPath = path.join(PUBLIC, 'manifest.webmanifest')
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))

  test('manifest.webmanifest has the required installable fields', () => {
    expect(manifest.name).toBe('NeutralWire')
    expect(manifest.short_name).toBe('NeutralWire')
    expect(manifest.start_url).toBe('/')
    expect(manifest.display).toBe('standalone')
    expect(manifest.theme_color).toMatch(/^#[0-9a-fA-F]{6}$/)
  })

  test('manifest icons are 192 and 512 px and exist as PNGs', () => {
    for (const size of [192, 512]) {
      const icon = manifest.icons.find(
        (entry: { sizes?: string }) => entry.sizes === `${size}x${size}`,
      )
      expect(icon).toBeDefined()
      expect(icon.type).toBe('image/png')
      const iconPath = path.join(PUBLIC, icon.src.replace(/^\//, ''))
      expect(fs.existsSync(iconPath)).toBe(true)
      expect(readPngSize(iconPath)).toEqual({ width: size, height: size })
    }
  })

  test('layout registers the client-only SW and export rewrites the manifest link', () => {
    const layout = fs.readFileSync(
      path.join(ROOT, 'src', 'app', 'layout.tsx'),
      'utf8',
    )
    expect(layout).toContain('rel="manifest"')
    expect(layout).toContain("register('/sw.js'")
    expect(layout).toContain("updateViaCache: 'none'")
    const outIndex = path.join(OUT, 'index.html')
    if (fs.existsSync(outIndex)) {
      expect(fs.readFileSync(outIndex, 'utf8')).toContain(
        'href="/manifest.webmanifest"',
      )
    }
    const buildScript = fs.readFileSync(
      path.join(ROOT, 'scripts', 'build-static-pages.mjs'),
      'utf8',
    )
    expect(buildScript).toContain('/manifest.webmanifest')
  })

  test('sw.js is cache-versioned, purges old caches and skips stats/counters', () => {
    const sw = fs.readFileSync(path.join(PUBLIC, 'sw.js'), 'utf8')
    expect(sw).toMatch(/const SHELL_CACHE = 'neutralwire-shell-v\d+'/)
    expect(sw).toMatch(/const API_CACHE = 'neutralwire-api-v\d+'/)
    expect(sw).toMatch(/const IMG_CACHE = 'neutralwire-img-v\d+'/)
    expect(sw).toContain("startsWith('neutralwire-') && !CURRENT_CACHES.has(n)")
    expect(sw).toContain("reqUrl.pathname === '/stats'")
    expect(sw).toContain("reqUrl.pathname.startsWith('/stats/')")
    expect(sw).toContain("reqUrl.pathname === '/api/stats'")
    expect(sw).toContain("reqUrl.pathname.startsWith('/api/stats/')")
    expect(sw).toContain('reqUrl.origin !== self.location.origin')
    expect(sw).toContain('cache: \'no-store\'')
    expect(sw).toContain("req.url.includes('/_next/static/')")
    expect(sw).toContain("'/manifest.webmanifest'")
  })

  test('home-screen hint is quiet, mobile-only and remembered in localStorage', () => {
    const source = fs.readFileSync(
      path.join(ROOT, 'src', 'components', 'pwa-install-prompt.tsx'),
      'utf8',
    )
    expect(source).toContain('neutralwire:add-to-home-dismissed')
    expect(source).toContain('localStorage.setItem(DISMISS_KEY')
    expect(source).toContain('(max-width: 767px)')
    expect(source).toContain('Add to Home screen')
    expect(source).toContain('md:hidden')
    expect(source).not.toContain('AnimatePresence')
    expect(source).not.toContain('fixed')
  })

  test('manifest and sw.js are in the static export (source public/ and out/ when built)', () => {
    for (const dir of [PUBLIC, ...(fs.existsSync(OUT) ? [OUT] : [])]) {
      expect(fs.existsSync(path.join(dir, 'manifest.webmanifest'))).toBe(true)
      expect(fs.existsSync(path.join(dir, 'sw.js'))).toBe(true)
      expect(fs.existsSync(path.join(dir, 'icon-192.png'))).toBe(true)
      expect(fs.existsSync(path.join(dir, 'icon-512.png'))).toBe(true)
      const exported = JSON.parse(
        fs.readFileSync(path.join(dir, 'manifest.webmanifest'), 'utf8'),
      )
      expect(exported).toMatchObject({
        name: 'NeutralWire',
        short_name: 'NeutralWire',
        start_url: '/',
        display: 'standalone',
      })
    }
    const buildScript = fs.readFileSync(
      path.join(ROOT, 'scripts', 'build-static-pages.mjs'),
      'utf8',
    )
    expect(buildScript).toContain("path.join(OUT, 'manifest.webmanifest')")
    expect(buildScript).toContain("path.join(OUT, 'sw.js')")
  })
})
