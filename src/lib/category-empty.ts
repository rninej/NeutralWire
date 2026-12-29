/**
 * category-empty.ts — plain empty-state copy for home tabs that have no
 * stories right now, with a path to the matching topic hub where one exists.
 */

export interface EmptyCategoryLine {
  message: string
  href: string
  linkLabel: string
}

const HUB_CATEGORIES: Record<string, string> = {
  top: 'top',
  world: 'world',
  politics: 'politics',
  business: 'business',
  technology: 'technology',
  science: 'science',
  health: 'health',
  sports: 'sports',
}

export function emptyCategoryLine(category: string): EmptyCategoryLine | null {
  const hub = HUB_CATEGORIES[category]
  if (hub) {
    return {
      message: `No ${hub} stories in the last 24 hours.`,
      href: `/topic/${hub}/`,
      linkLabel: `See all ${hub} coverage`,
    }
  }
  if (category === 'blindspots') {
    return {
      message: 'No blindspot stories in the last 24 hours.',
      href: '/topics/',
      linkLabel: 'Browse topics',
    }
  }
  if (category === 'relevant' || category === 'mycountry') {
    return {
      message: 'No stories in the last 24 hours.',
      href: '/topics/',
      linkLabel: 'Browse topics',
    }
  }
  return null
}
