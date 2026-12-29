/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { buildStoryShareText } from '../src/lib/story-share'
import { buildRelatedStories } from '../src/lib/story-related.mjs'
import {
  STORY_EXPLANATION_TEXT,
  StoryExplanation,
  StoryShareAction,
} from '../src/components/story-share'

describe('story share text', () => {
  test('uses the singular for one outlet and includes the story URL', () => {
    const url = 'https://neutralwire.org/story/one-outlet'
    expect(
      buildStoryShareText({ outlets: 1, left: 1, centre: 0, right: 0 }, url),
    ).toBe(`1 outlet on this story: 1 left, 0 centre, 0 right\n${url}`)
  })

  test('uses the real outlet split for many outlets and includes the story URL', () => {
    const url = 'https://neutralwire.org/story/many-outlets'
    expect(
      buildStoryShareText({ outlets: 12, left: 5, centre: 3, right: 4 }, url),
    ).toBe(`12 outlets on this story: 5 left, 3 centre, 4 right\n${url}`)
  })
})

describe('story share action and explanation', () => {
  test('explanation says what the page is in one sentence', () => {
    const html = renderToStaticMarkup(<StoryExplanation />)
    expect(html).toContain('data-story-explanation')
    expect(html).toContain(STORY_EXPLANATION_TEXT)
    expect(STORY_EXPLANATION_TEXT).toContain('left, centre and right outlets')
  })

  test('share action carries the real share text, Web Share path and visible Copied state', () => {
    const text = buildStoryShareText(
      { outlets: 12, left: 5, centre: 3, right: 4 },
      'https://neutralwire.org/story/many-outlets',
    )
    const html = renderToStaticMarkup(
      <StoryShareAction text={text} title="A test story" />,
    )
    expect(html).toContain('data-nw-story-share')
    expect(html).toContain('data-nw-share-text="12 outlets on this story: 5 left, 3 centre, 4 right')
    expect(html).toContain('https://neutralwire.org/story/many-outlets')
    expect(html).toContain('navigator.share')
    expect(html).toContain('navigator.clipboard.writeText')
    expect(html).toContain("label.textContent = 'Copied'")
    expect(html).toContain('data-nw-share-status')
    expect(html).toContain('Share this story')
  })
})

describe('related stories', () => {
  const stories = [
    {
      id: 'a',
      title: 'England cricket win',
      latestSeen: 100,
      articles: [{ sourceId: 'bbc' }],
    },
    {
      id: 'b',
      title: 'England cricket loss',
      latestSeen: 200,
      articles: [{ sourceId: 'cnn' }],
    },
    {
      id: 'c',
      title: 'England rugby news',
      latestSeen: 50,
      articles: [{ sourceId: 'cnn' }],
    },
    {
      id: 'd',
      title: 'Local weather',
      latestSeen: 300,
      articles: [{ sourceId: 'bbc' }],
    },
    {
      id: 'e',
      title: 'France politics',
      latestSeen: 400,
      articles: [{ sourceId: 'reuters' }],
    },
    {
      id: 'f',
      title: 'France football',
      latestSeen: 150,
      articles: [{ sourceId: 'reuters' }],
    },
  ]

  test('picks 3 related stories by same outlet or shared entity, most recent first, never self', () => {
    const related = buildRelatedStories(stories, 3)
    const ids = new Set(stories.map((s) => s.id))
    expect(related.a.map((x: { id: string }) => x.id)).toEqual(['d', 'b', 'c'])
    for (const [id, rows] of Object.entries(related)) {
      expect(rows).toHaveLength(3)
      for (const row of rows as Array<{ id: string }>) {
        expect(row.id).not.toBe(id)
        expect(ids.has(row.id)).toBe(true)
      }
    }
  })

  test('fills with newest exported stories when fewer than 3 are related, never missing ids', () => {
    const small = [
      { id: 'one', title: 'Alpha story', latestSeen: 10, articles: [] },
      { id: 'two', title: 'Beta story', latestSeen: 20, articles: [] },
    ]
    const related = buildRelatedStories(small, 3)
    expect(related.one.map((x: { id: string }) => x.id)).toEqual(['two'])
    expect(related.two.map((x: { id: string }) => x.id)).toEqual(['one'])
  })
})

const outStoryDir = path.join(process.cwd(), 'out', 'story')
if (fs.existsSync(outStoryDir)) {
  describe('built static story pages', () => {
    test('all pages have explanation, share action and 3 related links that exist in the export', () => {
      const dirs = fs
        .readdirSync(outStoryDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
      const existing = new Set(dirs)
      expect(dirs.length).toBeGreaterThan(0)

      for (const id of dirs) {
        const html = fs.readFileSync(
          path.join(outStoryDir, id, 'index.html'),
          'utf8',
        )
        expect(html).toContain('data-story-explanation')
        expect(html).toContain(STORY_EXPLANATION_TEXT)
        expect(html).toContain('data-nw-story-share')
        expect(html).toContain('data-nw-share-text="')

        const section = html.match(
          /<section[^>]*aria-labelledby="related-stories-heading"[^>]*>[\s\S]*?<\/section>/,
        )
        expect(section).not.toBeNull()
        const hrefs = [
          ...(section?.[0] || '').matchAll(/href="\/story\/([^"/]+)\//g),
        ].map((match) => match[1])
        expect(hrefs).toHaveLength(3)
        for (const relatedId of hrefs) {
          expect(relatedId).not.toBe(id)
          expect(existing.has(relatedId)).toBe(true)
        }
      }
    })
  })
}
