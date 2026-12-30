#!/usr/bin/env node
/**
 * Write public/llms.txt and public/llms-full.txt from the built open-data
 * snapshot. Runs after build-open-data and again before the Pages export so
 * the two text files match the deployed snapshot and counts.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildLlmsText, buildLlmsFullText } from '../src/lib/llms-content.mjs'

export function writeLlmsFiles(root = process.cwd()) {
  const dataFile = path.join(root, 'public', 'data', 'open-data.json')
  let data = null
  try {
    data = JSON.parse(fs.readFileSync(dataFile, 'utf8'))
  } catch {
    // Fall back to the default counts and wording.
  }
  const publicDir = path.join(root, 'public')
  fs.mkdirSync(publicDir, { recursive: true })
  fs.writeFileSync(path.join(publicDir, 'llms.txt'), buildLlmsText(data))
  fs.writeFileSync(path.join(publicDir, 'llms-full.txt'), buildLlmsFullText(data))
  return {
    outlets: typeof data?.outletCount === 'number' ? data.outletCount : 96,
    stories: typeof data?.storyCount === 'number' ? data.storyCount : 2043,
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const info = writeLlmsFiles(process.cwd())
  console.log(
    `[llms] wrote public/llms.txt and public/llms-full.txt for ${info.stories} stories and ${info.outlets} outlets`,
  )
}
