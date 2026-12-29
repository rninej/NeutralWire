/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  EMBED_HEIGHT,
  EMBED_STORY_LIMIT,
  buildEmbedSnippet,
  parseStoryId,
  renderStoryEmbed,
  selectEmbedStoryIds,
} from '../src/lib/embed'
import type { EmbedStory } from '../src/lib/embed'
import { EmbedTool } from '../src/components/embed-tool'
import { buildSitemapEntries } from '../src/lib/sitemap-entries'

const STORY: EmbedStory = {
  title: 'Test story & <headline>',
  articles: [
    {
      title: 'Left headline',
      sourceName: 'Left Paper',
      link: 'https://left.example/a',
      leaning: 'left',
    },
    {
      title: 'Centre headline',
      sourceName: 'Centre Wire',
      link: 'https://centre.example/b',
      leaning: 'center',
    },
    {
      title: 'Right headline',
      sourceName: 'Right Times',
      link: 'https://right.example/c',
      leaning: 'right',
    },
  ],
}

describe('story embed page', () => {
  test('renders the three column labels, publisher links and attribution', () => {
    const html = renderStoryEmbed('s1', STORY)
    expect(html).toContain('<h2>Left</h2>')
    expect(html).toContain('<h2>Centre</h2>')
    expect(html).toContain('<h2>Right</h2>')
    expect(html).toContain('href="https://left.example/a"')
    expect(html).toContain('href="https://centre.example/b"')
    expect(html).toContain('href="https://right.example/c"')
    expect(html).toContain('Left headline')
    expect(html).toContain('Centre headline')
    expect(html).toContain('Right headline')
    expect(html).toContain('Coverage split by NeutralWire')
    expect(html).toContain('href="https://neutralwire.org/story/s1"')
    expect(html).toContain('href="https://neutralwire.org"')
    expect(html).toContain('name="robots" content="noindex, nofollow"')
    expect(html).not.toContain('<script')
  })

  test('escapes html and rejects unsafe publisher links', () => {
    const html = renderStoryEmbed('s1', {
      title: 'A & B',
      articles: [
        {
          title: '<b>Bad</b> headline',
          sourceName: 'Paper',
          link: 'javascript:alert(1)',
          leaning: 'left',
        },
      ],
    })
    expect(html).toContain('A &amp; B')
    expect(html).toContain('&lt;b&gt;Bad&lt;/b&gt; headline')
    expect(html).not.toContain('javascript:alert')
    expect(html).toContain('href="#"')
  })
})

describe('/embed snippet', () => {
  test('builds the iframe snippet with the id substituted and height 420', () => {
    const snippet = buildEmbedSnippet('abc123')
    expect(snippet).toContain('https://neutralwire.org/embed/story/abc123')
    expect(snippet).toContain(`height="${EMBED_HEIGHT}"`)
    expect(EMBED_HEIGHT).toBe(420)
    expect(snippet).toContain('https://neutralwire.org/story/abc123')
    expect(snippet).toContain('Coverage split by NeutralWire')
    expect(buildEmbedSnippet('bad id')).toBe('')
  })

  test('/embed tool renders the snippet with the correct id substituted', () => {
    const html = renderToStaticMarkup(
      <EmbedTool suggestions={[{ id: 'abc123', title: 'Example story' }]} />,
    )
    expect(html).toContain('https://neutralwire.org/embed/story/abc123')
    expect(html).toContain('https://neutralwire.org/story/abc123')
    expect(html).toContain('/embed/story/abc123')
    expect(html).toMatch(/height=(?:"|&quot;)420(?:"|&quot;)/)
    expect(html).toContain('Coverage split by NeutralWire')
    expect(html).toContain('Copy embed code')
  })

  test('parseStoryId reads story URLs, embed URLs and bare ids', () => {
    expect(parseStoryId('a1302iu8')).toBe('a1302iu8')
    expect(parseStoryId('https://neutralwire.org/story/a1302iu8')).toBe('a1302iu8')
    expect(parseStoryId('https://neutralwire.org/embed/story/a1302iu8')).toBe(
      'a1302iu8',
    )
    expect(parseStoryId('neutralwire.org/story/a1302iu8?ref=x')).toBe('a1302iu8')
    expect(parseStoryId('https://neutralwire.org/?topic=a1302iu8')).toBe('a1302iu8')
    expect(parseStoryId('https://example.com/story/a1302iu8')).toBe('a1302iu8')
    expect(parseStoryId('not a story')).toBeNull()
    expect(parseStoryId('')).toBeNull()
  })

  test('embed story ids stay inside the 2000 story page limit and are deduped', () => {
    const ids = Array.from({ length: 2100 }, (_, i) => `id${i}`)
    const picked = selectEmbedStoryIds(ids)
    expect(EMBED_STORY_LIMIT).toBe(2000)
    expect(picked.length).toBe(EMBED_STORY_LIMIT)
    expect(picked[0]).toBe('id0')
    expect(selectEmbedStoryIds(['a', 'a', 'bad id', 'b'])).toEqual(['a', 'b'])
    expect(selectEmbedStoryIds(null)).toEqual([])
  })
})

describe('sitemap embed URLs', () => {
  test('sitemap lists embed docs but not embed story URLs', () => {
    const entries = buildSitemapEntries('https://neutralwire.org', {
      categories: ['top', 'world'],
      stories: [{ id: 's1' }, { id: 's2' }],
    })
    expect(entries.length).toBeGreaterThan(0)
    expect(entries.map((e) => e.url)).toContain('https://neutralwire.org/embed/docs')
    expect(entries.some((e) => e.url.includes('/embed/story/'))).toBe(false)
    expect(entries.map((e) => e.url)).not.toContain('https://neutralwire.org/embed')
  })
})
