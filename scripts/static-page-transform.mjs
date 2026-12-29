/**
 * Pure post-processing transforms for static export HTML pages.
 * Kept separate from build-static-pages.mjs so unit tests can exercise them.
 */

/**
 * Strip Next.js hydration/RSC runtime from a fully server-rendered page.
 * Removes only:
 *  - script tags that load /_next/static/*.js
 *  - inline scripts containing self.__next_f.push(...) (the RSC payload)
 *  - preload/modulepreload links for /_next/static/*.js
 * Keeps stylesheets, JSON-LD, layout inline scripts and page copy handlers.
 */
export function stripNextRuntime(html) {
  if (typeof html !== 'string') return ''
  let out = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (tag) => {
    if (/\bsrc\s*=\s*["'][^"']*\/_next\/static\/[^"']*\.js[^"']*["']/i.test(tag)) return ''
    if (/self\.__next_f\b/.test(tag)) return ''
    return tag
  })
  out = out.replace(
    /<link\b[^>]*\brel\s*=\s*["'](?:preload|modulepreload)["'][^>]*>/gi,
    (tag) => {
      if (/\bas\s*=\s*["']script["']/i.test(tag) || /\bhref\s*=\s*["'][^"']*\/_next\/static\/[^"']*\.js/i.test(tag)) {
        return ''
      }
      return tag
    },
  )
  return out
}

/**
 * Return true when a static page is fully server-rendered and needs no Next
 * client runtime (story, outlet, media bias chart, embed docs and all stories).
 */
export function isStaticContentPage(rel) {
  if (!rel.endsWith('.html')) return false
  return (
    /^story\/[^/]+\/index\.html$/.test(rel) ||
    /^outlet\/[^/]+\/index\.html$/.test(rel) ||
    /^outlet\/[^/]+\/page\/\d+\/index\.html$/.test(rel) ||
    rel === 'media-bias-chart/index.html' ||
    rel === 'compare/index.html' ||
    /^compare\/[^/]+\/index\.html$/.test(rel) ||
    rel === 'reports/index.html' ||
    /^reports\/\d{4}-\d{2}-\d{2}\/index\.html$/.test(rel) ||
    rel === 'week/index.html' ||
    /^week\/\d{4}-W\d{2}\/index\.html$/.test(rel) ||
    rel === 'date/index.html' ||
    /^date\/\d{4}-\d{2}-\d{2}\/index\.html$/.test(rel) ||
    rel === 'embed/docs/index.html' ||
    rel === 'feeds/index.html' ||
    rel === 'method/index.html' ||
    rel === 'countries/index.html' ||
    /^country\/[^/]+\/index\.html$/.test(rel) ||
    rel === 'topics/index.html' ||
    /^topic\/[^/]+\/index\.html$/.test(rel) ||
    rel === 'all-stories/index.html' ||
    /^all-stories\/\d+\/index\.html$/.test(rel)
  )
}
