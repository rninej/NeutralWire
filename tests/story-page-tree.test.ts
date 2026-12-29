/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { isStaticContentPage, stripNextRuntime } from '../scripts/static-page-transform.mjs'

const ROOT = process.cwd()
const STORY_PAGE = path.join(ROOT, 'src', 'app', 'story', '[id]', 'page.tsx')

function resolveImport(fromFile: string, spec: string): string | null {
  if (!spec.startsWith('.') && !spec.startsWith('@/')) return null
  const base = spec.startsWith('@/')
    ? path.join(ROOT, 'src', spec.slice(2))
    : path.resolve(path.dirname(fromFile), spec)
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate
  }
  return null
}

function importClosure(entry: string): Set<string> {
  const seen = new Set<string>()
  const stack = [entry]
  while (stack.length > 0) {
    const file = stack.pop()!
    if (seen.has(file)) continue
    seen.add(file)
    const source = fs.readFileSync(file, 'utf8')
    // Runtime imports only: `import type` is erased at build time and does
    // not load the module or its data. Runtime imports of the full data or
    // outlet-list modules are what this guard forbids.
    const importRe = /(?:import|export)\s+(?!type\b)(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g
    for (const match of source.matchAll(importRe)) {
      const resolved = resolveImport(file, match[1])
      if (resolved) stack.push(resolved)
    }
  }
  return seen
}

describe('story page module tree stays small', () => {
  const closure = [...importClosure(STORY_PAGE)].map((file) => path.relative(ROOT, file).replace(/\\/g, '/'))

  test('does not import the full data module or the full outlet list module', () => {
    expect(closure).not.toContain('src/lib/static-data.ts')
    expect(closure).not.toContain('src/lib/news-sources.ts')
    expect(closure).not.toContain('src/lib/news-aggregator.ts')
    expect(closure).not.toContain('src/lib/open-data-core.mjs')
  })

  test('does not import client-only story widgets or the full open-data file', () => {
    expect(closure).not.toContain('src/components/bias-bar.tsx')
    expect(closure).not.toContain('src/components/story-summary-live.tsx')
    const page = fs.readFileSync(STORY_PAGE, 'utf8')
    expect(page).not.toContain('open-data.json')
    expect(page).not.toContain('static-data')
    const reader = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'story-page-data.ts'), 'utf8')
    expect(reader).not.toContain('open-data.json')
    expect(reader).not.toContain('news-sources')
  })
})

describe('static content page transform', () => {
  test('strips Next scripts and RSC while keeping CSS, JSON-LD and copy script', () => {
    const html = [
      '<html><head>',
      '<link rel="stylesheet" href="/_next/static/css/app.css">',
      '<link rel="preload" as="script" href="/_next/static/chunks/main.js">',
      '</head><body>',
      '<script src="/_next/static/chunks/react-dom.js" async=""></script>',
      '<script>self.__next_f.push([1,"payload"])</script>',
      '<script type="application/ld+json">{"@type":"NewsArticle"}</script>',
      '<script>window.__copy=1</script>',
      '</body></html>',
    ].join('')
    const out = stripNextRuntime(html)
    expect(out).toContain('href="/_next/static/css/app.css"')
    expect(out).toContain('application/ld+json')
    expect(out).toContain('window.__copy=1')
    expect(out).not.toContain('self.__next_f')
    expect(out).not.toContain('react-dom.js')
    expect(out).not.toContain('chunks/main.js')
  })

  test('applies only to server-rendered content HTML', () => {
    expect(isStaticContentPage('story/aobudax/index.html')).toBe(true)
    expect(isStaticContentPage('outlet/bbc-news/index.html')).toBe(true)
    expect(isStaticContentPage('media-bias-chart/index.html')).toBe(true)
    expect(isStaticContentPage('embed/docs/index.html')).toBe(true)
    expect(isStaticContentPage('all-stories/index.html')).toBe(true)
    expect(isStaticContentPage('all-stories/2/index.html')).toBe(true)
    expect(isStaticContentPage('index.html')).toBe(false)
    expect(isStaticContentPage('outlets/index.html')).toBe(false)
    expect(isStaticContentPage('embed/index.html')).toBe(false)
  })
})
