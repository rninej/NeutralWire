/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  buildLeanSplit,
  countStoryLeanMentions,
  splitPercentages,
} from '../src/lib/lean-split.mjs'
import MethodPage from '../src/app/method/page'

const OUT = path.join(process.cwd(), 'out')
const sum = (p: { left: number; center: number; right: number }) =>
  p.left + p.center + p.right

describe('shared lean split rule', () => {
  test('shares are mentions divided by total mentions and always add to 100', () => {
    const cases: [number, number, number, [number, number, number]][] = [
      [2, 2, 1, [40, 40, 20]],
      [1, 2, 0, [33, 67, 0]],
      [1, 0, 2, [33, 0, 67]],
      [1, 1, 1, [34, 33, 33]],
      [10, 9, 0, [53, 47, 0]],
      [519, 1090, 477, [25, 52, 23]],
    ]
    for (const [left, center, right, expected] of cases) {
      const percents = splitPercentages({ left, center, right })
      expect([percents.left, percents.center, percents.right]).toEqual(expected)
      expect(sum(percents)).toBe(100)
    }
  })

  test('zero mentions returns 0/0/0 instead of inventing shares', () => {
    expect(splitPercentages({ left: 0, center: 0, right: 0 })).toEqual({
      left: 0,
      center: 0,
      right: 0,
    })
    const split = buildLeanSplit({ left: 0, center: 0, right: 0 })
    expect(split.total).toBe(0)
    expect(split.percents).toEqual({ left: 0, center: 0, right: 0 })
  })

  test('one story adds one mention per lean present, not one per outlet', () => {
    const counts = countStoryLeanMentions([
      new Set(['left', 'left', 'center']),
      new Set(['left', 'right']),
      new Set(),
    ])
    expect(counts).toEqual({ left: 2, center: 1, right: 1 })
    expect(sum(splitPercentages(counts))).toBe(100)
  })

  test('method page states the rule, worked example, what is left out and links', () => {
    const html = renderToStaticMarkup(<MethodPage />)
    expect(html).not.toContain('self.__next_f')
    expect(html).not.toMatch(/<script[^>]+src="\/_next\/static\/[^"]+\.js/)
    for (const text of [
      'How we count lean splits',
      'story-lean mention',
      'stories with no lean label among their outlets are left out',
      'add to 100',
      'data-method-example',
      'href="/countries"',
      'href="/topics"',
      'href="/reports"',
      'href="/media-bias-chart"',
    ]) {
      expect(html).toContain(text)
    }
  })
})

function htmlFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...htmlFiles(full))
    else if (entry.isFile() && entry.name.endsWith('.html')) out.push(full)
  }
  return out
}

if (fs.existsSync(OUT)) {
  describe('generated pages: every split adds to 100', () => {
    const files = htmlFiles(OUT)
    const tags: {
      file: string
      total: number
      left: number
      center: number
      right: number
      tag: string
    }[] = []
    const missingAttrs: string[] = []
    const missingMethodLink: string[] = []
    const pagesWithSplit = new Set<string>()

    for (const file of files) {
      const html = fs.readFileSync(file, 'utf8')
      const visible = html.replace(/<script\b[\s\S]*?<\/script>/gi, '')
      if (!visible.includes('data-split-check') && !visible.includes('data-split="')) continue
      const tagsInPage =
        visible.match(/<[^>]*\b(?:data-split-check|data-split)="[^"]*"[^>]*>/g) ||
        visible.match(/<[^>]*\bdata-split-check\b[^>]*>/g) ||
        []
      if (tagsInPage.length === 0) continue
      pagesWithSplit.add(path.relative(OUT, file))
      if (!/href="\/method\/?"/.test(visible)) {
        missingMethodLink.push(path.relative(OUT, file))
      }
      for (const tag of tagsInPage) {
        const attr = (name: string) => {
          const match = tag.match(new RegExp(`${name}="([^"]*)"`))
          return match ? match[1] : null
        }
        let raw: {
          total: string | null
          left: string | null
          center: string | null
          right: string | null
        }
        const compact = attr('data-split')
        if (compact !== null) {
          const parts = compact.split(',')
          raw = {
            total: parts[0] ?? null,
            left: parts[1] ?? null,
            center: parts[2] ?? null,
            right: parts[3] ?? null,
          }
        } else {
          raw = {
            total: attr('data-split-total'),
            left: attr('data-split-left-percent'),
            center: attr('data-split-center-percent'),
            right: attr('data-split-right-percent'),
          }
        }
        if (
          raw.total === null ||
          raw.left === null ||
          raw.center === null ||
          raw.right === null
        ) {
          missingAttrs.push(`${path.relative(OUT, file)}: ${tag.slice(0, 200)}`)
          continue
        }
        tags.push({
          file: path.relative(OUT, file),
          total: Number(raw.total),
          left: Number(raw.left),
          center: Number(raw.center),
          right: Number(raw.right),
          tag,
        })
      }
    }

    test('the build contains split markup across many pages', () => {
      expect(tags.length).toBeGreaterThan(500)
      expect(pagesWithSplit.size).toBeGreaterThan(100)
    })

    test('every split element has the four split attributes', () => {
      expect(missingAttrs).toEqual([])
    })

    test('every split on every generated page adds to exactly 100', () => {
      const failures: string[] = []
      for (const row of tags) {
        if (
          !Number.isInteger(row.total) ||
          !Number.isInteger(row.left) ||
          !Number.isInteger(row.center) ||
          !Number.isInteger(row.right)
        ) {
          failures.push(`${row.file}: non-integer split ${row.tag.slice(0, 160)}`)
          continue
        }
        if (row.total === 0) {
          if (row.left !== 0 || row.center !== 0 || row.right !== 0) {
            failures.push(`${row.file}: zero total with non-zero shares ${row.tag.slice(0, 160)}`)
          }
          continue
        }
        if (row.total < 0) {
          failures.push(`${row.file}: negative total ${row.tag.slice(0, 160)}`)
          continue
        }
        if (
          row.left < 0 ||
          row.center < 0 ||
          row.right < 0 ||
          row.left > 100 ||
          row.center > 100 ||
          row.right > 100
        ) {
          failures.push(`${row.file}: share out of range ${row.tag.slice(0, 160)}`)
          continue
        }
        if (row.left + row.center + row.right !== 100) {
          failures.push(
            `${row.file}: ${row.left}% + ${row.center}% + ${row.right}% = ${
              row.left + row.center + row.right
            }% ${row.tag.slice(0, 160)}`,
          )
        }
      }
      expect(failures).toEqual([])
    })

    test('every page that shows a split links to /method', () => {
      expect(missingMethodLink).toEqual([])
    })

    test('/method is built, static and listed in sitemap.xml', () => {
      const methodFile = path.join(OUT, 'method', 'index.html')
      expect(fs.existsSync(methodFile)).toBe(true)
      const html = fs.readFileSync(methodFile, 'utf8')
      expect(html).not.toContain('self.__next_f')
      expect(html).not.toMatch(/<script[^>]+src="\/_next\/static\/[^"]+\.js/)
      expect(html).toContain('data-method-example')
      expect(html).toContain('How we count lean splits')
      const sitemap = fs.readFileSync(path.join(OUT, 'sitemap.xml'), 'utf8')
      expect(sitemap).toContain('<loc>https://neutralwire.org/method</loc>')
      for (const rel of [
        'index.html',
        'compare/index.html',
        'stats/index.html',
      ]) {
        const page = path.join(OUT, rel)
        if (!fs.existsSync(page)) continue
        expect(fs.readFileSync(page, 'utf8')).toMatch(/href="\/method\/?"/)
      }
    })
  })
}
