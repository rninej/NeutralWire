/**
 * story-share.ts — pure share-text builder for story pages.
 * Uses the story's real outlet and lean counts. No tracking, no third-party
 * scripts.
 */
import { plural } from './plural'

export interface StoryShareCounts {
  outlets: number
  left: number
  centre: number
  right: number
}

/**
 * Short ready-to-paste sentence with the real outlet split, followed by the
 * story URL. Example:
 *   "12 outlets on this story: 5 left, 3 centre, 4 right"
 *   "https://neutralwire.org/story/<id>"
 */
export function buildStoryShareText(
  counts: StoryShareCounts,
  url: string,
): string {
  const outlets = Math.max(0, Math.trunc(counts.outlets))
  const left = Math.max(0, Math.trunc(counts.left))
  const centre = Math.max(0, Math.trunc(counts.centre))
  const right = Math.max(0, Math.trunc(counts.right))
  const sentence = `${plural(outlets, 'outlet')} on this story: ${left} left, ${centre} centre, ${right} right`
  return `${sentence}\n${url}`
}
