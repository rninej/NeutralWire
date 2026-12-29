/**
 * compare-embed.ts — pure builders for the static /embed/compare/<pair> block.
 *
 * No imports beyond types, no request-time work. The route renders these
 * strings at build time from the same compare snapshot as /compare/<pair>.
 * The embed uses no scripts, no tracking and no cookies.
 */

import type { ComparePageData } from './compare-pages'

export const SITE_ORIGIN = 'https://neutralwire.org'

/** Fixed iframe size used in the copyable snippet. */
export const COMPARE_EMBED_WIDTH = 400
export const COMPARE_EMBED_HEIGHT = 320

/** Up to this many shared headline pairs are shown in the compact block. */
export const COMPARE_EMBED_STORY_LIMIT = 3

const PAIR_KEY_RE = /^[a-z0-9-]+-vs-[a-z0-9-]+$/

export function isValidComparePairKey(value: unknown): boolean {
  return typeof value === 'string' && PAIR_KEY_RE.test(value)
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function leanClass(leaning: string): string {
  if (leaning === 'left') return 'nwc-left'
  if (leaning === 'right') return 'nwc-right'
  return 'nwc-center'
}

export interface CompareEmbedTarget {
  key: string
  a: { name: string }
  b: { name: string }
}

/** Copyable iframe snippet for one built compare pair. */
export function buildCompareEmbedSnippet(target: CompareEmbedTarget): string {
  if (!target || !isValidComparePairKey(target.key)) return ''
  const key = target.key
  const embedUrl = `${SITE_ORIGIN}/embed/compare/${encodeURIComponent(key)}`
  const title = `${target.a.name} vs ${target.b.name} coverage — NeutralWire`
  return `<iframe src="${embedUrl}" width="${COMPARE_EMBED_WIDTH}" height="${COMPARE_EMBED_HEIGHT}" style="border:0;max-width:100%" title="${escapeHtml(title)}" loading="lazy"></iframe>`
}

function renderSide(
  outlet: { name: string; label: string; leaning: string },
  side: 'a' | 'b',
): string {
  return (
    `<div class="nwc-outlet nwc-${side}">` +
    `<span class="nwc-name">${escapeHtml(outlet.name)}</span>` +
    `<span class="nwc-lean ${leanClass(outlet.leaning)}">${escapeHtml(outlet.label)}</span>` +
    `</div>`
  )
}

function renderStory(
  story: ComparePageData['stories'][number],
  a: ComparePageData['a'],
  b: ComparePageData['b'],
): string {
  const headlineA = escapeHtml(story.headlineA || 'Headline not in this snapshot') || 'Headline not in this snapshot'
  const headlineB = escapeHtml(story.headlineB || 'Headline not in this snapshot') || 'Headline not in this snapshot'
  return (
    `<li class="nwc-story" data-embed-story="${escapeHtml(story.id)}">` +
    `<div class="nwc-side">` +
    `<span class="nwc-tag">${escapeHtml(a.name)}</span>` +
    `<p class="nwc-headline" title="${headlineA}">${headlineA}</p>` +
    `</div>` +
    `<div class="nwc-side nwc-b">` +
    `<span class="nwc-tag">${escapeHtml(b.name)}</span>` +
    `<p class="nwc-headline" title="${headlineB}">${headlineB}</p>` +
    `</div>` +
    `</li>`
  )
}

/** Full standalone HTML document for /embed/compare/<pair>. */
export function renderCompareEmbed(page: ComparePageData): string {
  const a = page.a
  const b = page.b
  const key = isValidComparePairKey(page.key) ? page.key : ''
  const compareUrl = `${SITE_ORIGIN}/compare/${encodeURIComponent(key)}`
  const title = `${a.name} vs ${b.name} coverage — NeutralWire`
  const countLabel = page.sharedCount === 1 ? 'shared story' : 'shared stories'
  const stories = page.stories.slice(0, COMPARE_EMBED_STORY_LIMIT)
  const storyList = stories.length
    ? `<ul class="nwc-list">${stories.map((story) => renderStory(story, a, b)).join('')}</ul>`
    : '<p class="nwc-empty">No shared stories are in this snapshot.</p>'

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(`${a.name} (${a.label}) and ${b.name} (${b.label}) shared ${page.sharedCount} of the same stories in the NeutralWire snapshot.`)}">
<link rel="canonical" href="${escapeHtml(`${SITE_ORIGIN}/embed/compare/${encodeURIComponent(key)}`)}">
<style>
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#fff;color:#111}
body{font:12px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
.nwc{max-width:${COMPARE_EMBED_WIDTH}px;margin:0 auto;padding:10px 12px}
.nwc-head{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:6px;align-items:center}
.nwc-outlet{min-width:0}
.nwc-outlet.nwc-b{text-align:right}
.nwc-name{display:block;font-size:12.5px;font-weight:700;line-height:1.2;overflow-wrap:anywhere}
.nwc-lean{display:inline-block;margin-top:2px;padding:1px 5px;border:1px solid #ddd;border-radius:999px;background:#f7f7f7;color:#444;font-size:9px;font-weight:700;letter-spacing:.05em;text-transform:uppercase}
.nwc-lean.nwc-left{color:#1d4ed8;border-color:#bfdbfe;background:#eff6ff}
.nwc-lean.nwc-center{color:#525252;border-color:#e5e5e5;background:#f7f7f7}
.nwc-lean.nwc-right{color:#b91c1c;border-color:#fecaca;background:#fef2f2}
.nwc-vs{color:#777;font-size:10px;font-weight:700}
.nwc-count{margin:6px 0;color:#333;font-size:11px}
.nwc-count strong{font-size:13px}
.nwc-list{list-style:none;margin:0;padding:0;border-top:1px solid #e7e7e7}
.nwc-story{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;padding:6px 0;border-bottom:1px solid #e7e7e7}
.nwc-side{min-width:0}
.nwc-tag{display:block;margin-bottom:1px;overflow:hidden;color:#777;font-size:8.5px;letter-spacing:.04em;text-overflow:ellipsis;text-transform:uppercase;white-space:nowrap}
.nwc-headline{display:-webkit-box;margin:0;overflow:hidden;font-size:11px;font-weight:600;line-height:1.25;overflow-wrap:anywhere;-webkit-box-orient:vertical;-webkit-line-clamp:2}
.nwc-empty{margin:8px 0;color:#666;font-size:11px}
.nwc-method{margin:6px 0 0;color:#555;font-size:9.5px;line-height:1.3}
.nwc-data{margin:5px 0 0;font-size:10px;font-weight:600}
.nwc-data a{color:#111;text-decoration:underline}
@media (max-width:340px){
.nwc{padding:8px 10px}
.nwc-name{font-size:12px}
.nwc-story{gap:6px;padding:5px 0}
.nwc-headline{font-size:10.5px}
}
</style>
</head>
<body>
<main class="nwc" data-compare-embed="${escapeHtml(key)}" data-shared-count="${page.sharedCount}">
<header class="nwc-head">
${renderSide(a, 'a')}
<span class="nwc-vs">vs</span>
${renderSide(b, 'b')}
</header>
<p class="nwc-count"><strong>${page.sharedCount}</strong> ${countLabel} in this snapshot</p>
${storyList}
<p class="nwc-method">Method: both outlets covered these stories in the NeutralWire snapshot of the last ${page.snapshotStoryCount} stories. This is not a rating of either outlet.</p>
<p class="nwc-data"><a href="${escapeHtml(compareUrl)}" target="_top" rel="noopener">Data: neutralwire.org</a></p>
</main>
</body>
</html>`
}
