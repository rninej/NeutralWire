/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  CATEGORY_ROOM_SLUGS,
  HOME_CATEGORY_ROOM_SLUGS,
  buildBlindspotsRoom,
  buildCategoryRoomFromSnapshot,
  ensureCategoryRoomsFromSnapshot,
  snapshotCategoryCounts,
} from '../src/lib/category-rooms-core.mjs'
import { verifyHomeCategoryRooms } from '../scripts/home-assets.mjs'
import { emptyCategoryLine } from '../src/lib/category-empty'

function topic(
  id: string,
  title: string,
  articles: Array<{ category: string; leaning?: string; sourceId?: string }>,
  latestSeen = 100,
) {
  return {
    topicId: id,
    title,
    latestSeen,
    coverage: articles.length,
    leanLeft: articles.filter((a) => a.leaning === 'left').length,
    leanCenter: articles.filter((a) => a.leaning === 'center').length,
    leanRight: articles.filter((a) => a.leaning === 'right').length,
    articles,
  }
}

function fixtureStories() {
  return {
    tech: {
      topic: topic(
        'tech-1',
        'Tech story',
        [{ category: 'top' }, { category: 'technology', leaning: 'left', sourceId: 'a' }],
        200,
      ),
    },
    sports: {
      topic: topic(
        'sports-1',
        'Sports story',
        [{ category: 'sports', leaning: 'right', sourceId: 'b' }],
        150,
      ),
    },
    world: {
      topic: topic('world-1', 'World story', [{ category: 'world', leaning: 'center', sourceId: 'c' }], 120),
    },
    blindspot: {
      topic: topic(
        'blind-1',
        'One-sided story',
        [
          { category: 'technology', leaning: 'left', sourceId: 'a' },
          { category: 'technology', leaning: 'left', sourceId: 'a2' },
          { category: 'technology', leaning: 'left', sourceId: 'a3' },
        ],
        180,
      ),
    },
  }
}

describe('home category room builders', () => {
  test('builds a category room from snapshot article categories only', () => {
    const stories = fixtureStories()
    const counts = snapshotCategoryCounts(stories)
    expect(counts.technology).toBe(2)
    expect(counts.sports).toBe(1)

    const room = buildCategoryRoomFromSnapshot(stories, 'technology', 500)
    expect(room.category).toBe('technology')
    expect(room.topics.map((t: { topicId: string }) => t.topicId)).toEqual(['tech-1', 'blind-1'])
    expect(room.articleCount).toBe(5)
    expect(room.sourceCount).toBe(3)
  })

  test('fills empty and wrongly labelled rooms, keeps good rooms and derives blindspots', () => {
    const stories = fixtureStories()
    const existingWorld = { category: 'world', topics: [{ topicId: 'old-world' }] }
    const wrongTech = { category: 'top', topics: [{ topicId: 'tech-1' }] }
    const { rooms, repaired } = ensureCategoryRoomsFromSnapshot(
      {
        world: existingWorld,
        technology: wrongTech,
        sports: { category: 'sports', topics: [] },
        blindspots: { category: 'blindspots', topics: [] },
      },
      stories,
      999,
    )

    expect(rooms.world).toBe(existingWorld)
    expect(repaired).toContain('technology')
    expect(repaired).toContain('sports')
    expect(rooms.technology.category).toBe('technology')
    expect(rooms.technology.topics.map((t: { topicId: string }) => t.topicId)).toEqual([
      'tech-1',
      'blind-1',
    ])
    expect(rooms.sports.topics.map((t: { topicId: string }) => t.topicId)).toEqual(['sports-1'])
    expect(rooms.blindspots.topics.map((t: { topicId: string }) => t.topicId)).toContain('blind-1')
    expect(rooms.blindspots.sections.technology.length).toBeGreaterThan(0)
    const blind = rooms.blindspots.topics.find((t: { topicId: string }) => t.topicId === 'blind-1')
    expect(blind.blindspotSide).toBe('left')
    expect(blind.blindspotPct).toBe(0)
  })

  test('returns an empty blindspots room when nothing meets the rule', () => {
    const rooms = {
      top: {
        category: 'top',
        topics: [
          topic('balanced', 'Balanced', [
            { category: 'top', leaning: 'left' },
            { category: 'top', leaning: 'right' },
          ]),
        ],
      },
    }
    const room = buildBlindspotsRoom(rooms, 50)
    expect(room.topics).toEqual([])
    expect(room.sections).toEqual({})
  })
})

describe('home category build guard', () => {
  function writeOutFixture(rooms: Record<string, unknown>, stories: Record<string, unknown>) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nw-category-rooms-'))
    const newsDir = path.join(tmp, 'data', 'news')
    const storiesDir = path.join(tmp, 'data', 'stories')
    fs.mkdirSync(newsDir, { recursive: true })
    fs.mkdirSync(storiesDir, { recursive: true })
    for (const cat of HOME_CATEGORY_ROOM_SLUGS) {
      fs.writeFileSync(
        path.join(newsDir, `${cat}.json`),
        JSON.stringify(
          rooms[cat] || {
            category: cat,
            topics: [],
          },
        ),
      )
    }
    for (const [id, story] of Object.entries(stories)) {
      fs.writeFileSync(path.join(storiesDir, `${id}.json`), JSON.stringify(story))
    }
    return tmp
  }

  test('fails when a category room is empty but the snapshot has stories for it', () => {
    const stories = fixtureStories()
    const { rooms } = ensureCategoryRoomsFromSnapshot({}, stories, 999)
    const broken = { ...rooms, technology: { category: 'technology', topics: [] } }
    const tmp = writeOutFixture(broken, stories)
    try {
      expect(() => verifyHomeCategoryRooms(tmp)).toThrow(/technology.*0 stories.*snapshot has 2/)
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  })

  test('passes when category rooms are filled from the snapshot', () => {
    const stories = fixtureStories()
    const { rooms } = ensureCategoryRoomsFromSnapshot({}, stories, 999)
    const tmp = writeOutFixture(rooms, stories)
    try {
      const result = verifyHomeCategoryRooms(tmp)
      expect(result.counts.technology).toBe(2)
      expect(result.counts.sports).toBe(1)
      expect(result.counts.blindspots).toBe(1)
      expect(result.snapshotCounts.technology).toBe(2)
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  })

  test('fails when a category room carries another category label', () => {
    const stories = fixtureStories()
    const { rooms } = ensureCategoryRoomsFromSnapshot({}, stories, 999)
    const broken = { ...rooms, technology: { ...rooms.technology, category: 'top' } }
    const tmp = writeOutFixture(broken, stories)
    try {
      expect(() => verifyHomeCategoryRooms(tmp)).toThrow(/wrong category data/)
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  })
})

describe('empty category line', () => {
  test('gives a plain line and topic hub link for Tech', () => {
    expect(emptyCategoryLine('technology')).toEqual({
      message: 'No technology stories in the last 24 hours.',
      href: '/topic/technology/',
      linkLabel: 'See all technology coverage',
    })
    expect(emptyCategoryLine('sports')?.href).toBe('/topic/sports/')
  })

  test('blindspots points to the topics index and custom topics return null', () => {
    expect(emptyCategoryLine('blindspots')).toEqual({
      message: 'No blindspot stories in the last 24 hours.',
      href: '/topics/',
      linkLabel: 'Browse topics',
    })
    expect(emptyCategoryLine('custom:ai')).toBeNull()
    expect(CATEGORY_ROOM_SLUGS).toContain('sports')
  })
})
