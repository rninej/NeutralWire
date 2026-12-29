export const STORY_EXPLANATION_TEXT =
  'This page shows how left, centre and right outlets report the same story, so you can compare their headlines side by side.'

/** One-line explanation above the story headline list, for search visitors. */
export function StoryExplanation() {
  return (
    <p
      data-story-explanation
      className="mt-3 text-sm leading-relaxed text-muted-foreground"
    >
      {STORY_EXPLANATION_TEXT}
    </p>
  )
}

const SHARE_SCRIPT = `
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
    var label = button.querySelector('[data-nw-share-label]');
    var status = button.parentElement
      ? button.parentElement.querySelector('[data-nw-share-status]')
      : null;
    if (label) label.textContent = 'Copied';
    if (status) status.textContent = 'Copied';
    if (button._nwShareTimer) clearTimeout(button._nwShareTimer);
    button._nwShareTimer = setTimeout(function () {
      if (label) label.textContent = 'Share this story';
      if (status) status.textContent = '';
    }, 2200);
  }
  function copyText(text, button) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { markCopied(button); }, function () {
        try { fallbackCopy(text); markCopied(button); } catch (e) {}
      });
    } else {
      try { fallbackCopy(text); markCopied(button); } catch (e) {}
    }
  }
  document.addEventListener('click', function (event) {
    var target = event.target;
    var button = target && target.closest ? target.closest('[data-nw-story-share]') : null;
    if (!button) return;
    event.preventDefault();
    var text = button.getAttribute('data-nw-share-text') || '';
    var title = button.getAttribute('data-nw-share-title') || '';
    if (navigator.share) {
      try {
        var shared = navigator.share({ title: title, text: text });
        if (shared && typeof shared.catch === 'function') {
          shared.catch(function (err) {
            if (!err || err.name !== 'AbortError') copyText(text, button);
          });
        }
      } catch (err) {
        if (!err || err.name !== 'AbortError') copyText(text, button);
      }
      return;
    }
    copyText(text, button);
  });
})();
`

/**
 * Story-page share action: copies the ready-to-paste outlet split and URL.
 * Uses the Web Share API when the browser has it, with copy as fallback.
 * One tiny inline handler; no third-party scripts, no tracking.
 */
export function StoryShareAction({
  text,
  title,
}: {
  text: string
  title: string
}) {
  return (
    <div className="mt-4" data-nw-share-action>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          data-nw-story-share
          data-nw-share-text={text}
          data-nw-share-title={title}
          className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground shadow-sm transition-transform hover:scale-[1.03] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          aria-label="Share this story with its outlet split"
        >
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="18" cy="5" r="3" />
            <circle cx="6" cy="12" r="3" />
            <circle cx="18" cy="19" r="3" />
            <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
          </svg>
          <span data-nw-share-label>Share this story</span>
        </button>
        <span
          data-nw-share-status
          role="status"
          aria-live="polite"
          className="text-xs font-semibold text-emerald-700 dark:text-emerald-400"
        />
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground">
        Copies the outlet split and story link.
      </p>
      <script dangerouslySetInnerHTML={{ __html: SHARE_SCRIPT }} />
    </div>
  )
}
