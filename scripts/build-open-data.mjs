#!/usr/bin/env node
/**
 * Build-time open-data download.
 * Reads the same public/data/ snapshot the site ships plus the outlet labels
 * in src/lib/news-sources.ts, and writes public/data/open-data.json.
 * No request-time work.
 */
import fs from 'node:fs'
import path from 'node:path'
import { buildOpenData, parseNewsSources } from '../src/lib/open-data-core.mjs'

const ROOT = process.cwd()
const DATA_DIR = path.join(ROOT, 'public', 'data')
const STORIES_DIR = path.join(DATA_DIR, 'stories')
const OUT_FILE = path.join(DATA_DIR, 'open-data.json')

function main() {
  if (!fs.existsSync(path.join(DATA_DIR, 'manifest.json'))) {
    console.error('[open-data] public/data/manifest.json is missing; run export-static-data first')
    process.exit(1)
  }

  const manifest = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'manifest.json'), 'utf8'))
  const sourcesText = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'news-sources.ts'), 'utf8')
  const sources = parseNewsSources(sourcesText)

  const stories = []
  if (fs.existsSync(STORIES_DIR)) {
    const files = fs
      .readdirSync(STORIES_DIR)
      .filter((name) => name.endsWith('.json'))
      .sort()
    for (const file of files) {
      try {
        const raw = JSON.parse(fs.readFileSync(path.join(STORIES_DIR, file), 'utf8'))
        const topic = raw?.topic || raw
        if (topic && topic.topicId && topic.title) {
          stories.push({ id: file.replace(/\.json$/, ''), topic })
        }
      } catch {
        // Skip a malformed snapshot file; the rest of the dataset stays usable.
      }
    }
  }

  const openData = buildOpenData({
    sources,
    stories,
    generatedAt: new Date().toISOString(),
    snapshotUpdatedAt: manifest.updatedAt || '',
  })

  fs.writeFileSync(OUT_FILE, JSON.stringify(openData))
  console.log(
    `[open-data] wrote ${outletsLine(openData)} to public/data/open-data.json (${(
      fs.statSync(OUT_FILE).size / 1024
    ).toFixed(0)} KB)`,
  )
}

function outletsLine(data) {
  return `${data.outletCount} outlets, ${data.storyCount} stories`
}

main()
