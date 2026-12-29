import { blueskyShareUrl, whatsappShareUrl, xShareUrl } from '@/lib/share'

const COPY_SCRIPT = `
(function () {
  function fallbackCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try { document.execCommand('copy'); } finally { document.body.removeChild(area); }
  }
  function markCopied(button) {
    var label = button.querySelector('[data-nw-copy-label]');
    var status = button.parentElement && button.parentElement.parentElement
      ? button.parentElement.parentElement.querySelector('[data-nw-copy-status]')
      : null;
    if (label) label.textContent = 'Copied';
    if (status) status.textContent = 'Link copied to clipboard';
    if (button._nwTimer) clearTimeout(button._nwTimer);
    button._nwTimer = setTimeout(function () {
      if (label) label.textContent = 'Copy link';
      if (status) status.textContent = '';
    }, 2000);
  }
  function copy(button) {
    var url = button.getAttribute('data-nw-copy-url') || '';
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { markCopied(button); }, function () {
        try { fallbackCopy(url); markCopied(button); } catch (e) {}
      });
    } else {
      try { fallbackCopy(url); markCopied(button); } catch (e) {}
    }
  }
  document.addEventListener('click', function (event) {
    var target = event.target;
    var button = target && target.closest ? target.closest('[data-nw-copy-url]') : null;
    if (!button) return;
    event.preventDefault();
    copy(button);
  });
})();
`

/**
 * Share buttons for a story page: X, Bluesky, WhatsApp and copy link.
 * Plain links and one tiny inline clipboard handler. No third-party scripts,
 * no tracking, and no client framework bundle on static story pages.
 */
export function ShareButtons({ url, title }: { url: string; title: string }) {
  const btn =
    'inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background'

  return (
    <section aria-label="Share this story" className="mt-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">
          Share
        </span>
        <a
          href={xShareUrl(url, title)}
          target="_blank"
          rel="noopener noreferrer"
          className={btn}
          aria-label="Share on X"
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
            <path d="M18.9 2H22l-7.1 8.1L23.3 22h-6.6l-5.1-6.7L5.7 22H2.6l7.6-8.7L1.3 2h6.8l4.6 6.1L18.9 2Zm-1.1 18h1.7L7.1 3.9H5.3L17.8 20Z" />
          </svg>
          X
        </a>
        <a
          href={blueskyShareUrl(url, title)}
          target="_blank"
          rel="noopener noreferrer"
          className={btn}
          aria-label="Share on Bluesky"
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
            <path d="M12 10.8C10.9 8.6 8 4.7 5.3 3.2 2.8 1.8 2 2.6 2 4.6c0 1.5.6 5.3 1 6 .5 1.6 1.8 2.1 3.4 1.9-2 .3-3.9 1-1.5 3.9 2.6 2.7 4.2-.6 4.8-2.3.3-.9.5-1.9.6-2.7.1.8.3 1.8.6 2.7.6 1.7 2.2 5 4.8 2.3 2.4-2.9.5-3.6-1.5-3.9 1.6.2 2.9-.3 3.4-1.9.4-.7 1-4.5 1-6 0-2-.8-2.8-3.3-1.4C16 4.7 13.1 8.6 12 10.8Z" />
          </svg>
          Bluesky
        </a>
        <a
          href={whatsappShareUrl(url, title)}
          target="_blank"
          rel="noopener noreferrer"
          className={btn}
          aria-label="Share on WhatsApp"
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
            <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18a8 8 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 20Zm4.4-6c-.2-.1-1.4-.7-1.6-.8-.2-.1-.4-.1-.5.1l-.7.9c-.1.2-.3.2-.5.1a6.5 6.5 0 0 1-3.2-2.8c-.1-.2 0-.4.1-.5l.4-.5c.1-.2.1-.3 0-.5l-.7-1.7c-.2-.4-.4-.4-.5-.4h-.5c-.2 0-.5.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 2.6 1 2.6.7 3.1.7.5 0 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2 0-.1-.2-.2-.4-.3Z" />
          </svg>
          WhatsApp
        </a>
        <button
          type="button"
          data-nw-copy-url={url}
          className={btn}
          aria-label="Copy link to this story"
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.5 1.5" />
            <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.5-1.5" />
          </svg>
          <span data-nw-copy-label>Copy link</span>
        </button>
      </div>
      <span data-nw-copy-status role="status" aria-live="polite" className="sr-only" />
      <p className="mt-2 text-xs">
        <a
          href="/embed"
          className="font-medium text-muted-foreground hover:underline"
        >
          Embed this story
        </a>
      </p>
      <script dangerouslySetInnerHTML={{ __html: COPY_SCRIPT }} />
    </section>
  )
}
