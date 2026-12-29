/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import EmbedDocsPage, {
  EmbedDocsView,
  metadata,
} from '../src/app/embed/docs/page'
import { buildEmbedSnippet, EMBED_HEIGHT } from '../src/lib/embed'
import { buildEmbedDocs, buildEmbedDocsScript } from '../src/lib/embed-docs'
import {
  OPEN_DATA_DOI,
  OPEN_DATA_DOI_URL,
  OPEN_DATA_LICENSE_URL,
} from '../src/lib/open-data-schema'
import { buildSitemapEntries } from '../src/lib/sitemap-entries'

const OUT = path.join(process.cwd(), 'out')
const BUILT_PAGE = path.join(OUT, 'embed', 'docs', 'index.html')

type DocsApi = {
  resolve: (raw: string) => { id: string | null; snippet: string; error: string }
  parseInput: (raw: string) => string | null
  buildSnippet: (id: string) => string
}

function loadClientScript(ids: string[]): DocsApi {
  const script = buildEmbedDocsScript(ids)
  const win: { NeutralWireEmbedDocs?: DocsApi } = {}
  const doc = { getElementById: () => null }
  new Function('window', 'document', script)(win, doc)
  expect(win.NeutralWireEmbedDocs).toBeDefined()
  return win.NeutralWireEmbedDocs as DocsApi
}

function extractScript(html: string): string {
  const match = html.match(
    /<script[^>]*data-embed-docs-script[^>]*>([\s\S]*?)<\/script>/,
  )
  expect(match).not.toBeNull()
  return match?.[1] || ''
}

function decodeHtml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}

describe('embed docs data and snippet builder', () => {
  test('uses exported story ids and builds the example snippet', () => {
    const docs = buildEmbedDocs(['a15i1dg8', 'bad id', 'story2', 'a15i1dg8'])
    expect(docs.ids).toEqual(['a15i1dg8', 'story2'])
    expect(docs.exampleId).toBe('a15i1dg8')
    expect(docs.exampleSnippet).toBe(buildEmbedSnippet('a15i1dg8'))
    expect(docs.exampleSnippet).toContain('https://neutralwire.org/embed/story/a15i1dg8')
    expect(docs.exampleSnippet).toContain(`height="${EMBED_HEIGHT}"`)
    expect(buildEmbedDocs([])).toEqual({ ids: [], exampleId: null, exampleSnippet: '' })
  })

  test('inline script builds the snippet for a valid id and NeutralWire URLs', () => {
    const api = loadClientScript(['a15i1dg8', 'story2'])
    const expected = buildEmbedSnippet('a15i1dg8')
    for (const input of [
      'a15i1dg8',
      'https://neutralwire.org/story/a15i1dg8',
      'https://www.neutralwire.org/story/a15i1dg8/',
      'neutralwire.org/story/a15i1dg8?ref=x',
      'https://neutralwire.org/embed/story/a15i1dg8',
      'https://neutralwire.org/?topic=a15i1dg8',
    ]) {
      expect(api.resolve(input)).toEqual({ id: 'a15i1dg8', snippet: expected, error: '' })
    }
    expect(api.resolve('https://neutralwire.org/story/story2').snippet).toBe(
      buildEmbedSnippet('story2'),
    )
  })

  test('inline script rejects invalid input and ids not in the export', () => {
    const api = loadClientScript(['a15i1dg8'])
    const empty = api.resolve('')
    expect(empty.id).toBeNull()
    expect(empty.snippet).toBe('')
    expect(empty.error).toBe('Paste a NeutralWire story URL or story id.')

    for (const input of [
      'not a story',
      'https://example.com/story/a15i1dg8',
      'javascript:alert(1)',
      'https://neutralwire.org/about',
    ]) {
      const bad = api.resolve(input)
      expect(bad.id).toBeNull()
      expect(bad.snippet).toBe('')
      expect(bad.error).toBe('That is not a NeutralWire story URL or story id.')
    }

    const missing = api.resolve('https://neutralwire.org/story/not-in-export')
    expect(missing.id).toBeNull()
    expect(missing.snippet).toBe('')
    expect(missing.error).toBe('That story is not in the current NeutralWire export.')
  })
})

describe('/embed/docs page', () => {
  const docs = buildEmbedDocs(['a15i1dg8', 'story2'])
  const html = renderToStaticMarkup(<EmbedDocsView docs={docs} />)
  const decoded = decodeHtml(html)

  test('has search metadata, canonical and Open Graph tags', () => {
    expect(String(metadata.title)).toContain('Embed a story widget')
    expect(String(metadata.description)).toContain('no account')
    expect(metadata.alternates?.canonical).toBe('/embed/docs')
    expect(metadata.openGraph).toBeDefined()
    const og = metadata.openGraph as Record<string, unknown>
    expect(String(og.title)).toContain('Embed a story widget')
    expect(og.url).toBe('/embed/docs')
    expect(String(og.description)).toContain('no tracking')
  })

  test('explains what it shows, who it is for, and that it is free with no tracking', () => {
    expect(html).toContain('data-docs-section="shows"')
    expect(html).toContain('data-docs-section="who"')
    expect(html).toContain('data-docs-section="free"')
    expect(html).toContain('left, centre and right')
    expect(html).toContain('bloggers')
    expect(html).toContain('small news sites')
    expect(html).toContain('newsletters')
    expect(html).toContain('Free, no account, no tracking')
    expect(html).toContain('You do not need an account or a key.')
    expect(html).toContain('no tracking scripts, no cookies and no ads')
  })

  test('renders the snippet builder, example, open data line and links', () => {
    expect(html).toContain('data-embed-builder')
    expect(html).toContain('id="embed-story-input"')
    expect(html).toContain('value="https://neutralwire.org/story/a15i1dg8"')
    expect(html).toContain('data-embed-output')
    expect(html).toContain('data-embed-copy')
    expect(html).toContain('data-embed-error')
    expect(html).toContain('Copy snippet')
    expect(decoded).toContain('https://neutralwire.org/embed/story/a15i1dg8')
    expect(decoded).toContain('https://neutralwire.org/story/a15i1dg8')
    expect(decoded).toContain(`height="${EMBED_HEIGHT}"`)

    expect(html).toContain('data-example-snippet="story"')
    expect(html).toContain('data-no-feed-widget')
    expect(html).toContain('no generic feed widget')
    expect(html).toContain('one example snippet only')

    expect(html).toContain('data-open-data-note')
    expect(html).toContain(OPEN_DATA_DOI)
    expect(html).toContain(OPEN_DATA_DOI_URL)
    expect(html).toContain(OPEN_DATA_LICENSE_URL)
    expect(html).toContain('CC BY 4.0')
    expect(html).toContain('href="/data"')
    expect(html).toContain('href="/embed"')
  })

  test('embeds the plain inline script and exposes the builder API', () => {
    const script = extractScript(html)
    expect(script).toContain('window.NeutralWireEmbedDocs')
    expect(script).toContain('embed-docs-builder')
    const win: { NeutralWireEmbedDocs?: DocsApi } = {}
    new Function('window', 'document', script)(win, { getElementById: () => null })
    const api = win.NeutralWireEmbedDocs as DocsApi
    expect(api.resolve('a15i1dg8').snippet).toBe(buildEmbedSnippet('a15i1dg8'))
    expect(api.resolve('bad id').error).toBe(
      'That is not a NeutralWire story URL or story id.',
    )
  })

  test('is listed in the sitemap', () => {
    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: [],
      stories: [],
    })
    const entry = entries.find((e) => e.url === 'https://neutralwire.org/embed/docs')
    expect(entry).toBeDefined()
    expect(entry?.priority).toBe(0.7)
  })

  test('default page renders the builder even when the snapshot is missing', () => {
    const pageHtml = renderToStaticMarkup(<EmbedDocsPage />)
    expect(pageHtml).toContain('data-embed-builder')
    expect(pageHtml).toContain('data-embed-docs-script')
    expect(pageHtml).toContain('data-docs-section="shows"')
  })
})

if (fs.existsSync(BUILT_PAGE)) {
  describe('built /embed/docs page', () => {
    const html = fs.readFileSync(BUILT_PAGE, 'utf8')

    test('builds with sections, inline script, canonical and OG tags', () => {
      expect(html).toContain('data-embed-docs')
      expect(html).toContain('data-docs-section="shows"')
      expect(html).toContain('data-docs-section="who"')
      expect(html).toContain('data-docs-section="free"')
      expect(html).toContain('data-embed-builder')
      expect(html).toContain('data-embed-docs-script')
      expect(html).toContain('data-open-data-note')
      expect(html).toContain(OPEN_DATA_DOI)
      expect(html).toContain('CC BY 4.0')
      expect(html).not.toContain('self.__next_f')
      expect(html).not.toMatch(/<script[^>]+src="\/_next\/static\/[^"]+\.js/)
      expect(html).toMatch(
        /<link rel="canonical" href="https:\/\/neutralwire\.org\/embed\/docs\/?"/,
      )
      expect(html).toContain('property="og:title"')
      expect(html).toContain('property="og:description"')
      expect(html).toContain('property="og:url"')
      expect(extractScript(html)).toContain('window.NeutralWireEmbedDocs')
    })

    test('every example snippet src URL returns a real path in the export', () => {
      const examples = [...html.matchAll(
        /<code[^>]*data-example-snippet="story"[^>]*>([\s\S]*?)<\/code>/g,
      )]
      expect(examples.length).toBe(1)
      expect(html).toContain('data-no-feed-widget')
      expect(html).toContain('no generic feed widget')

      let checked = 0
      for (const example of examples) {
        const snippet = decodeHtml(example[1])
        const srcs = [...snippet.matchAll(
          /src="https:\/\/neutralwire\.org(\/embed\/story\/[^"]+)"/g,
        )]
        expect(srcs.length).toBeGreaterThan(0)
        for (const match of srcs) {
          const srcPath = match[1]
          const relative = srcPath.split('/').filter(Boolean)
          const base = path.join(OUT, ...relative)
          const exists =
            fs.existsSync(`${base}.html`) ||
            fs.existsSync(path.join(base, 'index.html')) ||
            fs.existsSync(base)
          expect(exists).toBe(true)
          checked += 1
        }
      }
      expect(checked).toBeGreaterThan(0)
      expect(fs.existsSync(path.join(OUT, 'embed', 'index.html'))).toBe(true)
    })

    test('built inline script accepts a real exported story id and rejects a bad id', () => {
      const api = loadClientScriptFrom(extractScript(html))
      const example = html.match(/data-example-id="([^"]+)"/)
      expect(example?.[1]).toBeTruthy()
      const id = example?.[1] as string
      expect(api.resolve(id).snippet).toBe(buildEmbedSnippet(id))
      expect(api.resolve('bad id').error).toBe(
        'That is not a NeutralWire story URL or story id.',
      )
      expect(fs.existsSync(path.join(OUT, 'embed', 'story', `${id}.html`))).toBe(true)
    })

    test('/embed and the home footer link to /embed/docs, and the sitemap lists it', () => {
      const embed = fs.readFileSync(path.join(OUT, 'embed', 'index.html'), 'utf8')
      expect(embed).toMatch(/href="\/embed\/docs\/?"/)
      const home = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8')
      expect(home).toMatch(/href="\/embed\/docs\/?"/)
      const sitemap = fs.readFileSync(path.join(OUT, 'sitemap.xml'), 'utf8')
      expect(sitemap).toContain('<loc>https://neutralwire.org/embed/docs</loc>')
    })
  })
}

function loadClientScriptFrom(script: string): DocsApi {
  const win: { NeutralWireEmbedDocs?: DocsApi } = {}
  new Function('window', 'document', script)(win, { getElementById: () => null })
  expect(win.NeutralWireEmbedDocs).toBeDefined()
  return win.NeutralWireEmbedDocs as DocsApi
}
