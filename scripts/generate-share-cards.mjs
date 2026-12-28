#!/usr/bin/env node
/**
 * Build-time generator for the static story share images.
 *
 * Reads public/data/manifest.json + public/data/stories/<id>.json and writes
 * a 1200x630 PNG for every story to public/share/story/<id>.png. These files
 * are served as static assets — no server function runs at request time.
 *
 * The drawing uses the same Geist fonts and next/og renderer as the rest of
 * the site. Runs as part of `prebuild` (after export-static-data.mjs).
 */
import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import { ImageResponse } from 'next/og.js'
import { cardContent, storyCardPath } from '../src/lib/share-card-core.mjs'

const ROOT = process.cwd()
const DATA_DIR = path.join(ROOT, 'public', 'data')
const OUT_DIR = path.join(ROOT, 'public', 'share', 'story')
const FONT_DIR = path.join(ROOT, 'src', 'app', 'api', 'og-image', 'fonts')
const CONCURRENCY = 32

const SITE_HOST = 'neutralwire.org'

function loadFonts() {
  const read = (file) => {
    const buf = fs.readFileSync(path.join(FONT_DIR, file))
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  }
  return [
    { name: 'Geist', data: read('regular.ttf'), weight: 400, style: 'normal' },
    { name: 'Geist', data: read('bold.ttf'), weight: 700, style: 'normal' },
  ]
}

const h = React.createElement

const SIDE_META = {
  left: { label: 'LEFT', dot: '#3b82f6', color: '#93c5fd', accent: '#3b82f6' },
  center: { label: 'CENTRE', dot: '#a1a1aa', color: '#d4d4d8', accent: '#a1a1aa' },
  right: { label: 'RIGHT', dot: '#ef4444', color: '#fca5a5', accent: '#ef4444' },
}

function sideColumn(key, side) {
  const meta = SIDE_META[key]
  const rows = []
  if (side.names.length === 0) {
    rows.push(
      h(
        'div',
        { key: 'none', style: { display: 'flex', fontSize: 20, color: '#71717a', marginTop: 12 } },
        'No coverage yet',
      ),
    )
  } else {
    side.names.forEach((name, i) => {
      rows.push(
        h(
          'div',
          {
            key: `${name}-${i}`,
            style: {
              display: 'flex',
              fontSize: 21,
              fontWeight: 700,
              color: '#f4f4f5',
              marginTop: i === 0 ? 14 : 8,
              lineHeight: 1.2,
            },
          },
          name,
        ),
      )
    })
    const more = side.count - side.names.length
    if (more > 0) {
      rows.push(
        h(
          'div',
          { key: 'more', style: { display: 'flex', fontSize: 18, color: '#a1a1aa', marginTop: 8 } },
          `+ ${more} more`,
        ),
      )
    }
  }
  return h(
    'div',
    {
      style: {
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        background: '#141416',
        border: '1px solid #27272a',
        borderTop: `4px solid ${meta.accent}`,
        borderRadius: 16,
        padding: '16px 20px',
      },
    },
    h(
      'div',
      { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } },
      h(
        'div',
        { style: { display: 'flex', alignItems: 'center' } },
        h('div', {
          style: {
            width: 12,
            height: 12,
            borderRadius: 6,
            background: meta.dot,
            marginRight: 10,
          },
        }),
        h(
          'div',
          {
            style: {
              fontSize: 18,
              fontWeight: 700,
              letterSpacing: 2,
              color: meta.color,
            },
          },
          meta.label,
        ),
      ),
      h(
        'div',
        { style: { display: 'flex', fontSize: 26, fontWeight: 700, color: '#ffffff' } },
        String(side.count),
      ),
    ),
    ...rows,
  )
}

function renderCard(content) {
  const { headline, sides, total } = content
  const headlineSize = headline.length > 90 ? 40 : headline.length > 55 ? 46 : 54
  return h(
    'div',
    {
      style: {
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        background: '#0a0a0a',
        color: '#fafafa',
        padding: '44px 56px 40px',
        fontFamily: 'Geist',
      },
    },
    // Brand row
    h(
      'div',
      { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } },
      h(
        'div',
        { style: { display: 'flex', alignItems: 'center' } },
        h(
          'div',
          {
            style: {
              width: 44,
              height: 44,
              borderRadius: 12,
              background: '#ffffff',
              color: '#0a0a0a',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 21,
              fontWeight: 700,
              marginRight: 16,
            },
          },
          'NW',
        ),
        h(
          'div',
          { style: { display: 'flex', flexDirection: 'column' } },
          h('div', { style: { display: 'flex', fontSize: 28, fontWeight: 700, letterSpacing: -0.5 } }, 'NeutralWire'),
          h(
            'div',
            { style: { display: 'flex', fontSize: 14, color: '#a1a1aa', letterSpacing: 2, marginTop: 2 } },
            'ONE STORY · EVERY SIDE',
          ),
        ),
      ),
      h(
        'div',
        {
          style: {
            display: 'flex',
            fontSize: 18,
            fontWeight: 700,
            color: '#d4d4d8',
            background: '#18181b',
            border: '1px solid #27272a',
            borderRadius: 999,
            padding: '8px 16px',
          },
        },
        `${total} ${total === 1 ? 'outlet' : 'outlets'}`,
      ),
    ),
    // Headline
    h(
      'div',
      {
        style: {
          display: 'flex',
          fontSize: headlineSize,
          fontWeight: 700,
          lineHeight: 1.14,
          letterSpacing: -1,
          marginTop: 18,
          marginBottom: 18,
          maxHeight: headlineSize * 1.14 * 3,
          overflow: 'hidden',
        },
      },
      headline,
    ),
    // Outlets split left / centre / right
    h(
      'div',
      { style: { display: 'flex', gap: 18, height: 214 } },
      sideColumn('left', sides.left),
      sideColumn('center', sides.center),
      sideColumn('right', sides.right),
    ),
    // Tri-colour bar + footer
    h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', marginTop: 20 } },
      h(
        'div',
        { style: { display: 'flex', height: 10, borderRadius: 6, overflow: 'hidden', marginBottom: 14 } },
        h('div', { style: { flex: 1, background: '#3b82f6' } }),
        h('div', { style: { flex: 1, background: '#a1a1aa' } }),
        h('div', { style: { flex: 1, background: '#ef4444' } }),
      ),
      h(
        'div',
        { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
        h('div', { style: { display: 'flex', fontSize: 22, fontWeight: 700 } }, SITE_HOST),
        h(
          'div',
          { style: { display: 'flex', fontSize: 20, color: '#a1a1aa' } },
          'Compare left, centre and right coverage',
        ),
      ),
    ),
  )
}

async function main() {
  const manifestFile = path.join(DATA_DIR, 'manifest.json')
  if (!fs.existsSync(manifestFile)) {
    console.warn('[share-cards] no public/data/manifest.json — skipping share card generation')
    return
  }
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
  const ids = [...new Set(manifest.storyIds || [])].filter((id) => typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id))

  fs.rmSync(OUT_DIR, { recursive: true, force: true })
  fs.mkdirSync(OUT_DIR, { recursive: true })
  if (ids.length === 0) {
    console.warn('[share-cards] no story ids in manifest — skipping share card generation')
    return
  }

  const fonts = loadFonts()
  const started = Date.now()
  let done = 0
  let failed = 0

  async function worker(queue) {
    while (queue.length > 0) {
      const id = queue.pop()
      let topic = {}
      try {
        const file = path.join(DATA_DIR, 'stories', `${id}.json`)
        if (fs.existsSync(file)) topic = JSON.parse(fs.readFileSync(file, 'utf8'))?.topic || {}
      } catch {
        // use generic card below
      }
      try {
        const content = cardContent(topic)
        const res = new ImageResponse(renderCard(content), { width: 1200, height: 630, fonts })
        const buf = Buffer.from(await res.arrayBuffer())
        const outFile = path.join(ROOT, 'public', storyCardPath(id))
        fs.writeFileSync(outFile, buf)
      } catch (err) {
        failed += 1
        console.warn(`[share-cards] failed for ${id}:`, err?.message || err)
      }
      done += 1
      if (done % 250 === 0) {
        console.log(`[share-cards] ${done}/${ids.length}`)
      }
    }
  }

  const queue = [...ids]
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker(queue)))
  const secs = ((Date.now() - started) / 1000).toFixed(1)
  console.log(`[share-cards] wrote ${done - failed}/${ids.length} story cards in ${secs}s`)
  if (failed > 0 && done === failed) {
    console.error('[share-cards] every card failed')
    process.exit(1)
  }
}

main().catch((err) => {
  console.error('[share-cards] failed:', err)
  process.exit(1)
})
