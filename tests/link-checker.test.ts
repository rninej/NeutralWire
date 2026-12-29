import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkSiteLinks, classifyUrl, resolveBuiltPath } from '../scripts/check-links.mjs'

const temps: string[] = []

function write(root: string, rel: string, content = '') {
  const full = join(root, rel)
  mkdirSync(join(full, '..'), { recursive: true })
  writeFileSync(full, content)
}

function makeFixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'nw-link-check-'))
  temps.push(root)
  write(
    root,
    'index.html',
    `<a href="/about">About</a>
     <a href="https://neutralwire.org/outlet/bbc-news">BBC</a>
     <a href="https://example.com/outside">Outside</a>
     <img src="/img/logo.png" alt="Logo">
     <script src="/app.js"></script>`,
  )
  write(root, 'about/index.html', '<a href="/">Home</a><a href="/feed/outlet/bbc-news.xml">Feed</a>')
  write(root, 'outlet/bbc-news/index.html', '<a href="/">Home</a>')
  write(root, 'img/logo.png', 'png')
  write(root, 'app.js', 'console.log(1)')
  write(
    root,
    'feed/outlet/bbc-news.xml',
    `<rss><channel>
      <link>https://neutralwire.org/outlet/bbc-news</link>
      <atom:link href="https://neutralwire.org/feed/outlet/bbc-news.xml"/>
      <item><link>https://neutralwire.org/</link></item>
    </channel></rss>`,
  )
  write(
    root,
    'sitemap.xml',
    `<urlset>
      <url><loc>https://neutralwire.org/</loc></url>
      <url><loc>https://neutralwire.org/about</loc></url>
      <url><loc>https://neutralwire.org/feeds/neutralwire.opml</loc></url>
    </urlset>`,
  )
  write(
    root,
    'feeds/neutralwire.opml',
    `<opml version="2.0"><body>
      <outline type="rss" text="BBC" xmlUrl="https://neutralwire.org/feed/outlet/bbc-news.xml" htmlUrl="https://neutralwire.org/outlet/bbc-news"/>
    </body></opml>`,
  )
  write(
    root,
    'data/feeds.json',
    JSON.stringify({
      outlets: [
        {
          slug: 'bbc-news',
          pagePath: '/outlet/bbc-news',
          feedPath: '/feed/outlet/bbc-news.xml',
        },
      ],
      pairs: [],
      dates: [],
      weeks: [],
      countries: [],
    }),
  )
  return root
}

afterEach(() => {
  while (temps.length > 0) {
    const dir = temps.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

describe('link checker', () => {
  test('passes a good fixture and ignores outside links', () => {
    const root = makeFixture()
    const result = checkSiteLinks({ outDir: root, log: () => {} })
    expect(result.ok).toBe(true)
    expect(result.deadLinks).toEqual([])
    expect(result.pagesChecked).toBe(3)
    expect(result.feedsChecked).toBe(1)
    expect(result.linksChecked).toBeGreaterThan(10)
  })

  test('fails on a dead internal HTML link and prints the page and target', () => {
    const root = makeFixture()
    write(root, 'about/index.html', '<a href="/">Home</a><a href="/missing-story">Missing</a>')
    const lines: string[] = []
    const result = checkSiteLinks({ outDir: root, log: (line: string) => lines.push(line) })
    expect(result.ok).toBe(false)
    expect(result.deadLinks).toHaveLength(1)
    expect(result.deadLinks[0].page).toBe('about/index.html')
    expect(result.deadLinks[0].target).toBe('/missing-story')
    const output = lines.join('\n')
    expect(output).toContain('DEAD about/index.html -> /missing-story')
    expect(output).toContain('summary: pages checked=3')
    expect(output).toContain('dead links before=')
    expect(output).toContain('after=1')
  })

  test('fails on a dead sitemap URL', () => {
    const root = makeFixture()
    write(
      root,
      'sitemap.xml',
      '<urlset><url><loc>https://neutralwire.org/</loc></url><url><loc>https://neutralwire.org/gone</loc></url></urlset>',
    )
    const result = checkSiteLinks({ outDir: root, log: () => {} })
    expect(result.ok).toBe(false)
    expect(result.deadLinks.some((d: { page: string; target: string }) => d.page === 'sitemap.xml' && d.target.includes('/gone'))).toBe(true)
  })

  test('fails on a dead OPML feed URL or htmlUrl', () => {
    const root = makeFixture()
    write(
      root,
      'feeds/neutralwire.opml',
      '<opml version="2.0"><body><outline type="rss" text="BBC" xmlUrl="https://neutralwire.org/feed/outlet/missing.xml" htmlUrl="https://neutralwire.org/outlet/missing"/></body></opml>',
    )
    const result = checkSiteLinks({ outDir: root, log: () => {} })
    expect(result.ok).toBe(false)
    expect(result.deadLinks.filter((d: { page: string }) => d.page === 'feeds/neutralwire.opml')).toHaveLength(2)
  })

  test('classifies own domains as internal and outside domains as external', () => {
    expect(classifyUrl('https://neutralwire.org/about')?.pathname).toBe('/about')
    expect(classifyUrl('https://www.neutralwire.org/about')?.pathname).toBe('/about')
    expect(classifyUrl('https://example.com/about')).toBeNull()
    expect(classifyUrl('mailto:hello@neutralwire.org')).toBeNull()
    expect(resolveBuiltPath('/about', new Set(['about/index.html']))).toBe('about/index.html')
  })
})
