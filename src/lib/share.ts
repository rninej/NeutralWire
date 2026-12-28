/**
 * share.ts — pure share URL builders (no third-party scripts, no tracking).
 * Every builder points at the canonical story page on neutralwire.org.
 */

/** Absolute canonical URL of a story page. */
export function storyShareUrl(siteUrl: string, id: string): string {
  return `${siteUrl.replace(/\/+$/, '')}/story/${encodeURIComponent(id)}`
}

/** X (Twitter) post intent. */
export function xShareUrl(url: string, title: string): string {
  const params = new URLSearchParams({ url, text: title })
  return `https://x.com/intent/post?${params.toString()}`
}

/** Bluesky compose intent (link preview comes from the page's og:image). */
export function blueskyShareUrl(url: string, title: string): string {
  const text = title ? `${title} ${url}` : url
  return `https://bsky.app/intent/compose?text=${encodeURIComponent(text)}`
}

/** WhatsApp share link. */
export function whatsappShareUrl(url: string, title: string): string {
  const text = title ? `${title} ${url}` : url
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

/** Reddit submit link. */
export function redditShareUrl(url: string, title: string): string {
  const params = new URLSearchParams({ url, title })
  return `https://www.reddit.com/submit?${params.toString()}`
}
