/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import { cardContent, partitionOutlets } from '../src/lib/share-card'
import { pickExampleStories } from '../src/lib/landing-examples'

describe('story share card outlets split', () => {
  test('partitions outlets by lean, dedupes per side and caps names', () => {
    const sides = partitionOutlets(
      [
        { sourceName: 'Guardian', leaning: 'left' },
        { sourceName: 'guardian', leaning: 'left' },
        { sourceName: 'NYT', leaning: 'left' },
        { sourceName: 'BBC', leaning: 'center' },
        { sourceName: 'Reuters', leaning: 'center' },
        { sourceName: 'Mail', leaning: 'right' },
        { sourceName: 'Unknown', leaning: '' },
        { sourceName: '', leaning: 'right' },
        { sourceName: 'Other', leaning: 'far-left' },
      ],
      1,
    )
    expect(sides.left).toEqual({ names: ['Guardian'], count: 2 })
    expect(sides.center).toEqual({ names: ['BBC'], count: 2 })
    expect(sides.right).toEqual({ names: ['Mail'], count: 1 })
  })

  test('handles missing articles', () => {
    const sides = partitionOutlets(null)
    expect(sides.left.count).toBe(0)
    expect(sides.center.names).toEqual([])
    expect(sides.right.count).toBe(0)
  })

  test('cardContent builds headline, sides and total', () => {
    const card = cardContent({
      title: 'A headline',
      articles: [
        { sourceName: 'A', leaning: 'left' },
        { sourceName: 'B', leaning: 'center' },
        { sourceName: 'C', leaning: 'right' },
        { sourceName: 'D', leaning: 'right' },
      ],
    })
    expect(card.headline).toBe('A headline')
    expect(card.total).toBe(4)
    expect(card.sides.right.count).toBe(2)
  })
})

describe('pickExampleStories', () => {
  const topics = [
    {
      topicId: 'one-sided',
      title: 'Only one side',
      articles: Array.from({ length: 9 }, (_, i) => ({ sourceName: `L${i}`, leaning: 'left' })),
    },
    {
      topicId: 'all-three',
      title: 'All three sides',
      articles: [
        { sourceName: 'Left A', leaning: 'left' },
        { sourceName: 'Centre A', leaning: 'center' },
        { sourceName: 'Right A', leaning: 'right' },
        { sourceName: 'Right B', leaning: 'right' },
      ],
    },
    {
      topicId: 'all-three',
      title: 'Duplicate',
      articles: [{ sourceName: 'X', leaning: 'left' }],
    },
    {
      topicId: 'two-sides',
      title: 'Two sides',
      articles: [
        { sourceName: 'L', leaning: 'left' },
        { sourceName: 'C', leaning: 'center' },
      ],
    },
    { topicId: '', title: 'No id', articles: [] },
    { topicId: 'no-title', title: '   ', articles: [] },
  ]

  test('prefers stories with all sides, then widest coverage, dedupes ids', () => {
    const picked = pickExampleStories(topics, 3)
    expect(picked.map((s) => s.id)).toEqual(['all-three', 'two-sides', 'one-sided'])
    expect(picked[0]).toMatchObject({
      title: 'All three sides',
      left: 1,
      center: 1,
      right: 2,
      total: 4,
    })
    expect(picked[0].outlets.left).toEqual(['Left A'])
    expect(picked[0].outlets.right).toEqual(['Right A', 'Right B'])
  })

  test('respects the limit and handles empty input', () => {
    expect(pickExampleStories(topics, 1).length).toBe(1)
    expect(pickExampleStories(null)).toEqual([])
    expect(pickExampleStories([], 3)).toEqual([])
  })
})
