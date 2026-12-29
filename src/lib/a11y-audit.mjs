/**
 * Small static HTML accessibility checks used by tests and the Pages build.
 * These are deliberately simple tag checks so they can run on the exported
 * HTML without a DOM library.
 */
const READ_MORE_RE = /^(?:read|learn|see|view|find out)\s+more\b/i

function attrValue(attrs, name) {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(attrs)
  if (m) return m[1] ?? m[2] ?? ''
  return /(?:^|\s)${name}(?:\s|$)/i.test(attrs) ? '' : null
}

function stripTags(html) {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp);/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Audit one HTML page. Returns issues that must fail a test/build:
 *  - no h1 or more than one h1
 *  - img with no alt attribute
 *  - img with no width/height attribute
 *  - a "read more" style link with no aria-label/title label
 */
export function auditPageHtml(html) {
  const issues = []
  const h1Count = (html.match(/<h1\b/gi) || []).length
  if (h1Count === 0) issues.push('missing h1')
  if (h1Count > 1) issues.push(`multiple h1 elements (${h1Count})`)

  const images = html.match(/<img\b[^>]*>/gi) || []
  const missingAlt = []
  const missingDimensions = []
  for (const tag of images) {
    const attrs = tag.replace(/^<img\b/i, '').replace(/>$/, '')
    if (attrValue(attrs, 'alt') === null) missingAlt.push(tag.slice(0, 120))
    if (attrValue(attrs, 'width') === null || attrValue(attrs, 'height') === null) {
      missingDimensions.push(tag.slice(0, 120))
    }
  }
  if (missingAlt.length > 0) issues.push(`img without alt (${missingAlt.length})`)
  if (missingDimensions.length > 0) issues.push(`img without width/height (${missingDimensions.length})`)

  const unlabeledReadMore = []
  const links = html.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) || []
  for (const link of links) {
    const openEnd = link.indexOf('>')
    const attrs = link.slice(2, openEnd)
    const inner = link.slice(openEnd + 1, -4)
    const visible = stripTags(inner)
    if (!READ_MORE_RE.test(visible)) continue
    // A label can be an aria-label, a title, or hidden context inside the link.
    const hasAria = attrValue(attrs, 'aria-label') !== null && attrValue(attrs, 'aria-label') !== ''
    const hasTitle = attrValue(attrs, 'title') !== null && attrValue(attrs, 'title') !== ''
    const hasHidden = /class=["'][^"']*(?:sr-only|visually-hidden)/i.test(inner)
    if (!hasAria && !hasTitle && !hasHidden) unlabeledReadMore.push(visible)
  }
  if (unlabeledReadMore.length > 0) {
    issues.push(`read-more link without label (${unlabeledReadMore.length})`)
  }

  return {
    ok: issues.length === 0,
    h1Count,
    imageCount: images.length,
    linkCount: links.length,
    missingAlt,
    missingDimensions,
    unlabeledReadMore,
    issues,
  }
}
