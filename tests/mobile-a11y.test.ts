import { describe, expect, test } from 'bun:test'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { auditPageHtml } from '../src/lib/a11y-audit.mjs'

const OK_PAGE = `<!doctype html><html><body><a href="#main-content">Skip to content</a><main id="main-content"><h1>Headline</h1><img src="/hero.jpg" alt="A real description" width="1200" height="630"><a href="/story">Read more<span class="sr-only"> about the headline</span></a></main></body></html>`

describe('page accessibility audit', () => {
  test('passes a page with one h1, alt text, dimensions and a labelled read-more link', () => {
    const result = auditPageHtml(OK_PAGE)
    expect(result.issues).toEqual([])
    expect(result.h1Count).toBe(1)
  })

  test('fails when a page has no h1', () => {
    const result = auditPageHtml(OK_PAGE.replace('<h1>Headline</h1>', ''))
    expect(result.ok).toBe(false)
    expect(result.issues).toContain('missing h1')
  })

  test('fails when a page has more than one h1', () => {
    const result = auditPageHtml(OK_PAGE.replace('<h1>Headline</h1>', '<h1>One</h1><h1>Two</h1>'))
    expect(result.ok).toBe(false)
    expect(result.issues.some((issue: string) => issue.startsWith('multiple h1'))).toBe(true)
  })

  test('fails when an image has no alt attribute', () => {
    const result = auditPageHtml(OK_PAGE.replace('alt="A real description" ', ''))
    expect(result.ok).toBe(false)
    expect(result.issues.some((issue: string) => issue.startsWith('img without alt'))).toBe(true)
    expect(result.missingAlt.length).toBe(1)
  })

  test('fails when an image has no width and height', () => {
    const result = auditPageHtml(OK_PAGE.replace('width="1200" height="630"', ''))
    expect(result.ok).toBe(false)
    expect(result.issues.some((issue: string) => issue.startsWith('img without width/height'))).toBe(true)
  })

  test('fails on an unlabelled read-more link', () => {
    const result = auditPageHtml(
      OK_PAGE.replace(
        'Read more<span class="sr-only"> about the headline</span>',
        'Read more',
      ),
    )
    expect(result.ok).toBe(false)
    expect(result.issues.some((issue: string) => issue.startsWith('read-more link without label'))).toBe(true)
    expect(result.unlabeledReadMore.length).toBe(1)
  })

  test('accepts an aria-label on a read-more link', () => {
    const result = auditPageHtml(
      OK_PAGE.replace(
        'href="/story">Read more<span class="sr-only"> about the headline</span>',
        'href="/story" aria-label="Read more about the headline">Read more',
      ),
    )
    expect(result.ok).toBe(true)
  })
})

const outRoot = join(process.cwd(), 'out')
function firstPage(dir: string): string | null {
  const root = join(outRoot, dir)
  if (!existsSync(root)) return null
  const entry = readdirSync(root, { withFileTypes: true }).find(
    (item) => item.isDirectory() && existsSync(join(root, item.name, 'index.html')),
  )
  return entry ? join(dir, entry.name, 'index.html') : null
}
const builtPages: Array<[string, string | null]> = [
  ['home', existsSync(join(outRoot, 'index.html')) ? 'index.html' : null],
  ['story', firstPage('story')],
  ['outlet', firstPage('outlet')],
  ['compare', firstPage('compare')],
  ['week', firstPage('week')],
]
const pagesAvailable = existsSync(outRoot) && builtPages.every(([, rel]) => rel !== null)

describe('built five busiest pages', () => {
  for (const [name, rel] of builtPages) {
    test.skipIf(!pagesAvailable)(`${name}: one h1, alt + dimensions on images, labelled read-more links`, () => {
      const html = readFileSync(join(outRoot, rel as string), 'utf8')
      const result = auditPageHtml(html)
      expect(result.issues).toEqual([])
      expect(result.h1Count).toBe(1)
    })
  }
})
