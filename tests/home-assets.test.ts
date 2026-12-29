import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  HOME_CATEGORY_ROOMS,
  HOME_COUNTRY_CODES,
  HOME_REQUIRED_JSON_PATHS,
  ensureHomeRooms,
  verifyHomeExportAssets,
  verifyStoryExportAssets,
} from '../scripts/home-assets.mjs'

function writeJson(root: string, urlPath: string, value: unknown) {
  const file = path.join(root, urlPath.replace(/^\/+/, ''))
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(value))
}

function seedRequired(root: string) {
  for (const url of HOME_REQUIRED_JSON_PATHS) writeJson(root, url, { topics: [] })
}

describe('home static export assets', () => {
  test('requires every category JSON, top-stories.json and country rooms', () => {
    expect(HOME_CATEGORY_ROOMS).toEqual(
      expect.arrayContaining([
        'top', 'world', 'politics', 'business', 'technology', 'science', 'health', 'sports', 'blindspots',
      ]),
    )
    expect(HOME_REQUIRED_JSON_PATHS).toContain('/top-stories.json')
    for (const cat of HOME_CATEGORY_ROOMS) {
      expect(HOME_REQUIRED_JSON_PATHS).toContain(`/data/news/${cat}.json`)
    }
    for (const cc of HOME_COUNTRY_CODES) {
      expect(HOME_REQUIRED_JSON_PATHS).toContain(`/data/news/relevant__${cc}.json`)
      expect(HOME_REQUIRED_JSON_PATHS).toContain(`/data/news/mycountry__${cc}.json`)
    }
  })

  test('verifier fails when a home-fetched JSON file is missing', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nw-home-assets-'))
    try {
      seedRequired(tmp)
      fs.rmSync(path.join(tmp, 'data/news/technology.json'))
      expect(() => verifyHomeExportAssets(tmp)).toThrow(/technology\.json/)
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  })

  test('verifier fails when /top-stories.json is missing', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nw-home-assets-'))
    try {
      seedRequired(tmp)
      fs.rmSync(path.join(tmp, 'top-stories.json'))
      expect(() => verifyHomeExportAssets(tmp)).toThrow(/top-stories\.json/)
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  })

  test('verifier passes when all home-fetched JSON files exist', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nw-home-assets-'))
    try {
      seedRequired(tmp)
      expect(verifyHomeExportAssets(tmp).checked).toBe(HOME_REQUIRED_JSON_PATHS.length)
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  })

  test('story verifier fails when a room story has no story file', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nw-story-assets-'))
    try {
      writeJson(tmp, '/data/news/top.json', {
        topics: [{ topicId: 'story-one', title: 'Story one' }],
      })
      writeJson(tmp, '/data/stories/story-one.json', { topic: { topicId: 'story-one' } })
      expect(verifyStoryExportAssets(tmp).checked).toBe(1)

      writeJson(tmp, '/data/news/top.json', {
        topics: [
          { topicId: 'story-one', title: 'Story one' },
          { topicId: 'missing-story', title: 'Missing story' },
        ],
      })
      expect(() => verifyStoryExportAssets(tmp)).toThrow(/data\/stories\/missing-story\.json/)
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  })

  test('home verifier also fails when a snapshot story file is missing', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nw-home-assets-'))
    try {
      seedRequired(tmp)
      writeJson(tmp, '/data/news/top.json', {
        topics: [{ topicId: 'missing-story', title: 'Missing story' }],
      })
      expect(() => verifyHomeExportAssets(tmp)).toThrow(/missing-story/)
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  })

  test('ensureHomeRooms fills missing categories and country rooms', () => {
    const rooms = ensureHomeRooms({
      top: { category: 'top', topics: [{ topicId: 't1', title: 'Top story' }] },
      'relevant__GB': {
        category: 'relevant',
        country: 'GB',
        topics: [{ topicId: 't2', title: 'UK story' }],
      },
    })
    for (const cat of HOME_CATEGORY_ROOMS) {
      expect(Array.isArray(rooms[cat].topics)).toBe(true)
    }
    expect(rooms['technology'].topics).toEqual([])
    expect(rooms['relevant__IT'].topics[0].topicId).toBe('t2')
    expect(rooms['mycountry__IT'].topics).toEqual([])
  })
})
