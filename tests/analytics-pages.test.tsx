/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { GoatCounterScript } from '../src/components/goatcounter-script'
import { isGoatCounterExcludedPath } from '../src/lib/goatcounter'
import { plural } from '../src/lib/plural'
import ExtensionPage from '../src/app/extension/page'
import StatsPage from '../src/app/stats/page'

const OUT = path.join(process.cwd(), 'out')
const TAG_RE = /data-goatcounter\s*=/g

function withGoatCounterCode<T>(fn: () => T): T {
  const previous = process.env.NEXT_PUBLIC_GOATCOUNTER_CODE
  process.env.NEXT_PUBLIC_GOATCOUNTER_CODE = 'neutralwire'
  try {
    return fn()
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_GOATCOUNTER_CODE
    else process.env.NEXT_PUBLIC_GOATCOUNTER_CODE = previous
  }
}

function countTags(html: string): number {
  return (html.match(TAG_RE) || []).length
}

describe('plural helper', () => {
  test('returns the singular for one and plural otherwise', () => {
    expect(plural(1, 'outlet')).toBe('1 outlet')
    expect(plural(2, 'outlet')).toBe('2 outlets')
    expect(plural(1, 'source')).toBe('1 source')
    expect(plural(3, 'source')).toBe('3 sources')
    expect(plural(1, 'story', 'stories')).toBe('1 story')
    expect(plural(2, 'story', 'stories')).toBe('2 stories')
  })
})

describe('GoatCounter page tag', () => {
  test('renders one async tag with the same site code and settings as home', () => {
    const html = withGoatCounterCode(() => renderToStaticMarkup(<GoatCounterScript />))
    expect(countTags(html)).toBe(1)
    expect(html).toContain('src="https://gc.zgo.at/count.js"')
    expect(html).toContain('data-goatcounter="https://neutralwire.goatcounter.com/count"')
    expect(html).toContain('async=""')
  })

  test('is excluded on /stats, counters, /embed and extension paths', () => {
    for (const pathname of [
      '/stats',
      '/stats/',
      '/api/stats',
      '/embed',
      '/embed/story/aobudax',
      '/extension',
      '/extension/index.html',
      '/counter/TOTAL.json',
      '/count',
      '/goatcounter',
    ]) {
      expect(isGoatCounterExcludedPath(pathname)).toBe(true)
    }
    for (const pathname of ['/', '/story/aobudax', '/outlet/bbc-news', '/data', '/alternatives', '/outlets']) {
      expect(isGoatCounterExcludedPath(pathname)).toBe(false)
    }
  })

  test('allowed page layouts include the tag; /stats and /extension render none', () => {
    for (const rel of [
      'src/app/outlet/[slug]/layout.tsx',
      'src/app/data/layout.tsx',
      'src/app/alternatives/layout.tsx',
      'src/app/outlets/layout.tsx',
    ]) {
      expect(fs.readFileSync(path.join(process.cwd(), rel), 'utf8')).toContain(
        '<GoatCounterScript />',
      )
    }
    expect(withGoatCounterCode(() => renderToStaticMarkup(<StatsPage />))).not.toContain(
      'data-goatcounter',
    )
    expect(withGoatCounterCode(() => renderToStaticMarkup(<ExtensionPage />))).not.toContain(
      'data-goatcounter',
    )
  })
})

const storyDir = path.join(OUT, 'story')
const builtStory = fs.existsSync(storyDir)
  ? fs
      .readdirSync(storyDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(storyDir, entry.name, 'index.html'))
      .find((file) => fs.existsSync(file))
  : undefined
const builtOutlet = path.join(OUT, 'outlet', 'bbc-news', 'index.html')

if (builtStory && fs.existsSync(builtOutlet)) {
  describe('built static pages', () => {
    test('story page has GoatCounter once, stays under 130 KB and ships no Next runtime JS', () => {
      const html = fs.readFileSync(builtStory, 'utf8')
      expect(countTags(html)).toBe(1)
      expect(html).toContain('src="https://gc.zgo.at/count.js"')
      expect(html).toContain('data-goatcounter="https://neutralwire.goatcounter.com/count"')
      expect(Buffer.byteLength(html)).toBeLessThan(130 * 1024)
      expect(html).not.toContain('self.__next_f')
      expect(html).not.toMatch(/<script[^>]+src="\/_next\/static\/[^"]+\.js/)
      expect(html).toContain('application/ld+json')
    })

    test('outlet page has GoatCounter once and ships no Next runtime JS', () => {
      const html = fs.readFileSync(builtOutlet, 'utf8')
      expect(countTags(html)).toBe(1)
      expect(html).toContain('src="https://gc.zgo.at/count.js"')
      expect(html).not.toContain('self.__next_f')
      expect(html).not.toMatch(/<script[^>]+src="\/_next\/static\/[^"]+\.js/)
    })

    test('/data, /alternatives and /outlets each have GoatCounter exactly once', () => {
      for (const rel of ['data/index.html', 'alternatives/index.html', 'outlets/index.html']) {
        const file = path.join(OUT, rel)
        if (!fs.existsSync(file)) continue
        expect(countTags(fs.readFileSync(file, 'utf8'))).toBe(1)
      }
    })

    test('/stats, /embed, embed stories and /extension do not have GoatCounter', () => {
      const excluded = [
        'stats/index.html',
        'embed/index.html',
        'extension/index.html',
        'embed/story/aobudax.html',
      ]
      for (const rel of excluded) {
        const file = path.join(OUT, rel)
        if (!fs.existsSync(file)) continue
        expect(countTags(fs.readFileSync(file, 'utf8'))).toBe(0)
      }
    })

    test('single-outlet story copy uses "1 outlet" and "1 source"', () => {
      const file = path.join(OUT, 'story', 'auicbi5', 'index.html')
      if (!fs.existsSync(file)) return
      const html = fs.readFileSync(file, 'utf8')
      expect(html).toContain('1 outlet')
      expect(html).not.toContain('1 outlets')
      expect(html).toContain('1 source')
      expect(html).not.toContain('1 sources')
    })
  })
}
