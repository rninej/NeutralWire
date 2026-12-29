import {
  HOME_LATEST_STORY_LINKS,
  STORY_PAGE_LIMIT,
  selectNewestStoryPages,
} from './story-pages'

import { splitPercentages } from './lean-split.mjs'

export const HOME_TOP_STORIES = HOME_LATEST_STORY_LINKS

export type StoryLean = 'left' | 'center' | 'right'

export interface StoryCounts {
  left: number
  center: number
  right: number
}

export interface TopStory {
  id: string
  title: string
  url: string
  counts: StoryCounts
  outlets: string[]
  leans: StoryLean[]
}

export interface TopStorySearchItem {
  id: string
  title: string
  url: string
  outlets: string[]
  leans: StoryLean[]
  counts: StoryCounts
  percents: StoryCounts
}

export interface TopStorySearchIndex {
  stories: TopStorySearchItem[]
}

export interface TopStoryIndexInput {
  id: string
  title: string
  latestSeen?: number | null
  outlets?: string[]
}

export interface TopStoryOpenInput {
  id?: string
  title?: string
  counts?: { left?: unknown; center?: unknown; right?: unknown } | null
  outlets?: unknown
}

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function leaningOf(value: unknown): StoryLean | null {
  const v = clean(value).toLowerCase()
  if (v === 'left') return 'left'
  if (v === 'center' || v === 'centre') return 'center'
  if (v === 'right') return 'right'
  return null
}

function countOf(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0
}

function addName(names: string[], seen: Set<string>, value: unknown) {
  const name = clean(value)
  if (!name) return
  const key = name.toLowerCase()
  if (seen.has(key)) return
  seen.add(key)
  names.push(name)
}

/**
 * Build the small top-stories list used by the home page and its search JSON.
 * Uses the same newest-first built story ids as the story pages, so every
 * home link points to a real static page.
 */
export function buildTopStories(
  indexStories: readonly TopStoryIndexInput[] | null | undefined,
  openStories: unknown,
  limit = HOME_TOP_STORIES,
): TopStory[] {
  const max = Math.max(0, Math.floor(limit))
  if (max === 0) return []
  const newest = selectNewestStoryPages(indexStories ?? [], STORY_PAGE_LIMIT).slice(0, max)
  const rawStories = Array.isArray(openStories) ? (openStories as TopStoryOpenInput[]) : []
  const byId = new Map<string, TopStoryOpenInput>()
  for (const raw of rawStories) {
    const id = clean(raw?.id)
    if (id && !byId.has(id)) byId.set(id, raw)
  }

  const out: TopStory[] = []
  for (const story of newest) {
    const raw = byId.get(story.id)
    const rawOutlets = raw && Array.isArray(raw.outlets) ? raw.outlets : []
    const names: string[] = []
    const seen = new Set<string>()
    const derived: StoryCounts = { left: 0, center: 0, right: 0 }

    for (const entry of rawOutlets) {
      if (typeof entry === 'string') {
        addName(names, seen, entry)
        continue
      }
      if (!entry || typeof entry !== 'object') continue
      const outlet = entry as { name?: unknown; rating?: unknown; leaning?: unknown }
      addName(names, seen, outlet.name)
      const lean = leaningOf(outlet.rating ?? outlet.leaning)
      if (lean) derived[lean] += 1
    }
    if (names.length === 0 && Array.isArray(story.outlets)) {
      for (const name of story.outlets) addName(names, seen, name)
    }

    const rawCounts =
      raw?.counts && typeof raw.counts === 'object'
        ? (raw.counts as { left?: unknown; center?: unknown; right?: unknown })
        : null
    const hasCounts =
      rawCounts !== null &&
      ['left', 'center', 'right'].every(
        (key) => typeof rawCounts[key as keyof typeof rawCounts] === 'number',
      )
    const counts: StoryCounts = hasCounts && rawCounts
      ? {
          left: countOf(rawCounts.left),
          center: countOf(rawCounts.center),
          right: countOf(rawCounts.right),
        }
      : derived
    const leans = (['left', 'center', 'right'] as const).filter(
      (lean) => counts[lean] > 0,
    )
    const title = clean(story.title) || clean(raw?.title)
    if (!title) continue
    out.push({
      id: story.id,
      title,
      url: `/story/${encodeURIComponent(story.id)}/`,
      counts,
      outlets: names,
      leans,
    })
  }
  return out
}

export function buildTopStoriesSearchIndex(
  stories: readonly TopStory[],
): TopStorySearchIndex {
  return {
    stories: stories.map((story) => ({
      id: story.id,
      title: story.title,
      url: story.url,
      outlets: story.outlets,
      leans: story.leans,
      counts: story.counts,
      percents: splitPercentages(story.counts),
    })),
  }
}

/**
 * Inline home-page search script. It does not fetch until the visitor types,
 * then loads /top-stories.json once and filters by headline, outlet or lean.
 */
export function buildTopStoriesSearchScript(): string {
  return `(function () {
  var input = document.getElementById("top-stories-search");
  var list = document.getElementById("top-stories-list");
  var status = document.getElementById("top-stories-search-status");
  if (!input || !list) return;
  var initial = list.innerHTML;
  var defaultStatus = status ? status.textContent : "";
  var cache = null;

  function norm(value) {
    return String(value || "").toLowerCase().replace(/centre/g, "center");
  }

  function makeStoryItem(story) {
    var li = document.createElement("li");
    li.className = "flex flex-col gap-0.5 py-1.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3";
    li.setAttribute("data-top-story", "");
    li.setAttribute("data-story-id", story.id || "");
    var link = document.createElement("a");
    link.href = story.url || ("/story/" + encodeURIComponent(story.id || ""));
    link.className = "text-xs font-medium hover:underline";
    link.textContent = story.title || "";
    var split = document.createElement("span");
    split.className = "shrink-0 text-[11px] tabular-nums text-muted-foreground";
    split.setAttribute("data-story-split", "");
    var counts = story.counts || {};
    var left = Number(counts.left) > 0 ? Math.floor(Number(counts.left)) : 0;
    var center = Number(counts.center) > 0 ? Math.floor(Number(counts.center)) : 0;
    var right = Number(counts.right) > 0 ? Math.floor(Number(counts.right)) : 0;
    var percents = story.percents || { left: 0, center: 0, right: 0 };
    split.setAttribute("data-split", [left + center + right, percents.left, percents.center, percents.right].join(","));
    split.textContent = "Left " + left + " · Centre " + center + " · Right " + right +
      " (" + percents.left + "% · " + percents.center + "% · " + percents.right + "%)";
    li.appendChild(link);
    li.appendChild(split);
    return li;
  }

  function render(stories, total) {
    list.textContent = "";
    for (var i = 0; i < stories.length; i++) list.appendChild(makeStoryItem(stories[i]));
    if (status) status.textContent = stories.length + " of " + total + " stories match.";
  }

  input.addEventListener("input", function () {
    var query = norm(input.value.trim());
    if (!query) {
      list.innerHTML = initial;
      if (status) status.textContent = defaultStatus;
      return;
    }
    if (!cache) {
      if (status) status.textContent = "Loading stories...";
      cache = fetch("/top-stories.json", { cache: "no-store" })
        .then(function (response) {
          if (!response.ok) throw new Error("search index unavailable");
          return response.json();
        })
        .then(function (data) {
          var stories = Array.isArray(data) ? data : (data && data.stories);
          if (!Array.isArray(stories)) throw new Error("bad search index");
          return stories;
        })
        .catch(function (error) {
          cache = null;
          if (status) status.textContent = "Search is not available right now.";
          throw error;
        });
    }
    cache
      .then(function (stories) {
        var matches = stories.filter(function (story) {
          var haystack = norm(
            [story.title, (story.outlets || []).join(" "), (story.leans || []).join(" ")].join(" ")
          );
          return haystack.indexOf(query) !== -1;
        });
        render(matches, stories.length);
      })
      .catch(function () {});
  });
})();`
}
