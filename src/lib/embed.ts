/**
 * embed.ts — pure builders for the static story embed.
 *
 * No imports and no request-time work: the embed story route renders these
 * strings at build time from public/data/stories/<id>.json, and /embed uses
 * the same snippet builder in the browser.
 */

export const SITE_ORIGIN = 'https://neutralwire.org'

/** Fixed iframe height used in the copyable snippet. */
export const EMBED_HEIGHT = 420

/** Same cap as the static story pages (newest entries in manifest order). */
export const EMBED_STORY_LIMIT = 2000

export interface EmbedArticle {
  title?: string
  sourceName?: string
  link?: string
  leaning?: string
}

export interface EmbedStory {
  title?: string
  articles?: EmbedArticle[] | null
}

const STORY_ID_RE = /^[A-Za-z0-9_-]{1,128}$/

export function isValidStoryId(value: unknown): boolean {
  return typeof value === 'string' && STORY_ID_RE.test(value)
}

/**
 * Keep the embed pages inside the same output limit as the story pages.
 * Order is kept (manifest order) and duplicates/invalid ids are dropped.
 */
export function selectEmbedStoryIds(ids: readonly string[] | null | undefined): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  if (!Array.isArray(ids)) return out
  for (const id of ids) {
    if (out.length >= EMBED_STORY_LIMIT) break
    if (!isValidStoryId(id) || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

/** Accept a story URL, an embed URL, a ?topic= URL or a bare story id. */
export function parseStoryId(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null
  const value = raw.trim()
  if (!value) return null
  if (isValidStoryId(value)) return value
  try {
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value)
      ? value
      : value.startsWith('/')
        ? `${SITE_ORIGIN}${value}`
        : `https://${value}`
    const url = new URL(withScheme)
    const match = /^\/(?:embed\/)?story\/([^/]+)\/?$/.exec(url.pathname)
    if (match) {
      const id = decodeURIComponent(match[1])
      if (isValidStoryId(id)) return id
    }
    const topic = url.searchParams.get('topic')
    if (topic && isValidStoryId(topic.trim())) return topic.trim()
  } catch {
    // Not a URL and not a bare id.
  }
  return null
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function safeHref(link: string | null | undefined): string {
  const value = (link || '').trim()
  if (!/^https?:\/\//i.test(value)) return '#'
  return escapeHtml(value)
}

const COLUMNS = [
  { key: 'left', label: 'Left' },
  { key: 'center', label: 'Centre' },
  { key: 'right', label: 'Right' },
] as const

function renderArticle(article: EmbedArticle): string {
  const outlet = escapeHtml((article.sourceName || 'Outlet').trim() || 'Outlet')
  const headline = escapeHtml((article.title || 'Untitled').trim() || 'Untitled')
  return (
    `<li><a href="${safeHref(article.link)}" target="_blank" rel="noopener noreferrer">` +
    `<span class="nw-outlet">${outlet}</span>` +
    `<span class="nw-headline">${headline}</span>` +
    `</a></li>`
  )
}

/** Full standalone HTML document for /embed/story/<id>. No scripts, no site chrome. */
export function renderStoryEmbed(id: string, story: EmbedStory | null | undefined): string {
  const safeId = isValidStoryId(id) ? id : ''
  const storyUrl = `${SITE_ORIGIN}/story/${encodeURIComponent(safeId)}`
  const title = escapeHtml((story?.title || 'Story coverage').trim() || 'Story coverage')
  const articles = Array.isArray(story?.articles) ? story.articles : []

  const sections = COLUMNS.map(({ key, label }) => {
    const rows = articles
      .filter((a) => a && a.leaning === key)
      .map((a) => renderArticle(a))
      .join('')
    const body = rows
      ? `<ul>${rows}</ul>`
      : '<p class="nw-empty">No coverage yet.</p>'
    return (
      `<section class="nw-col nw-${key}" aria-label="${label} coverage">` +
      `<h2>${label}</h2>${body}</section>`
    )
  }).join('')

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${title} — coverage split by NeutralWire</title>
<style>
*{box-sizing:border-box}
html{color-scheme:light}
body{margin:0;background:#fff;color:#111;font:13px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
.nw-embed{padding:12px}
.nw-embed h1{margin:0 0 10px;font-size:15px;line-height:1.25;font-weight:700}
.nw-cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.nw-col{min-width:0;border:1px solid #e5e5e5;border-radius:8px;padding:8px 9px;border-top:3px solid #a1a1a1}
.nw-left{border-top-color:#3b82f6}
.nw-center{border-top-color:#a1a1a1}
.nw-right{border-top-color:#ef4444}
.nw-col h2{margin:0 0 6px;font-size:10px;letter-spacing:.12em;text-transform:uppercase;font-weight:700}
.nw-left h2{color:#1d4ed8}
.nw-center h2{color:#525252}
.nw-right h2{color:#b91c1c}
.nw-col ul{margin:0;padding:0;list-style:none}
.nw-col li{margin:0 0 7px}
.nw-col li:last-child{margin-bottom:0}
.nw-col a{display:block;color:#111;text-decoration:none}
.nw-col a:hover .nw-headline{text-decoration:underline}
.nw-outlet{display:block;font-size:10px;font-weight:600;color:#666;margin-bottom:1px}
.nw-headline{display:block;font-size:11px;line-height:1.3;font-weight:600}
.nw-empty{margin:0;font-size:11px;color:#777}
.nw-credit{margin:10px 0 0;font-size:10px;line-height:1.4;color:#666}
.nw-credit a{color:#666;text-decoration:underline}
@media (max-width:460px){.nw-cols{grid-template-columns:1fr}}
</style>
</head>
<body>
<main class="nw-embed">
<h1>${title}</h1>
<div class="nw-cols">${sections}</div>
<p class="nw-credit"><a href="${storyUrl}" target="_top" rel="noopener">Coverage split by NeutralWire</a> · <a href="${SITE_ORIGIN}" target="_top" rel="noopener">neutralwire.org</a></p>
</main>
</body>
</html>`
}

/** Copyable iframe snippet used by /embed. Empty string for an invalid id. */
export function buildEmbedSnippet(id: string): string {
  if (!isValidStoryId(id)) return ''
  const encoded = encodeURIComponent(id)
  const embedUrl = `${SITE_ORIGIN}/embed/story/${encoded}`
  const storyUrl = `${SITE_ORIGIN}/story/${encoded}`
  return [
    `<iframe src="${embedUrl}" width="100%" height="${EMBED_HEIGHT}" style="border:0;max-width:100%" title="Coverage split by NeutralWire" loading="lazy"></iframe>`,
    `<p style="margin:6px 0 0;font:12px/1.4 system-ui,sans-serif"><a href="${storyUrl}">Coverage split by NeutralWire</a></p>`,
  ].join('\n')
}
