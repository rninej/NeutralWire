import {
  EMBED_HEIGHT,
  SITE_ORIGIN,
  buildEmbedSnippet,
  selectEmbedStoryIds,
} from './embed'

export interface EmbedDocsData {
  ids: string[]
  exampleId: string | null
  exampleSnippet: string
}

/**
 * Build the docs data from the same manifest ids that generate /embed/story/<id>.
 * Keeps the example and the inline validator on the same exported story set.
 */
export function buildEmbedDocs(
  manifestStoryIds: readonly string[] | null | undefined,
): EmbedDocsData {
  const ids = selectEmbedStoryIds(manifestStoryIds)
  const exampleId = ids[0] ?? null
  return {
    ids,
    exampleId,
    exampleSnippet: exampleId ? buildEmbedSnippet(exampleId) : '',
  }
}

/**
 * Inline browser script for the static /embed/docs/ builder.
 *
 * The script has no network calls. It accepts a NeutralWire story URL or id,
 * checks the id against the exported story ids, and writes the same iframe
 * snippet as buildEmbedSnippet(). It also exposes window.NeutralWireEmbedDocs
 * so unit tests can exercise the real inline code without a browser.
 */
export function buildEmbedDocsScript(ids: readonly string[]): string {
  const allowed = JSON.stringify(ids.join(' '))
  const site = JSON.stringify(SITE_ORIGIN)
  const height = JSON.stringify(EMBED_HEIGHT)
  return `(function () {
  var SITE = ${site};
  var HEIGHT = ${height};
  var ALLOWED = new Set(${allowed}.split(" ").filter(Boolean));
  var ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

  function parseInput(raw) {
    if (typeof raw !== "string") return null;
    var value = raw.trim();
    if (!value) return null;
    if (ID_RE.test(value)) return value;
    var withScheme = /^[a-z][a-z0-9+.-]*:\\/\\//i.test(value)
      ? value
      : value.charAt(0) === "/"
        ? SITE + value
        : "https://" + value;
    var url;
    try {
      url = new URL(withScheme);
    } catch (e) {
      return null;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    var host = url.hostname.toLowerCase();
    if (host !== "neutralwire.org" && host !== "www.neutralwire.org") return null;
    var match = /^\\/(?:embed\\/)?story\\/([^/]+)\\/?$/.exec(url.pathname);
    if (match) {
      var id = "";
      try {
        id = decodeURIComponent(match[1]);
      } catch (e) {
        return null;
      }
      return ID_RE.test(id) ? id : null;
    }
    var topic = url.searchParams.get("topic");
    if (topic && ID_RE.test(topic.trim())) return topic.trim();
    return null;
  }

  function buildSnippet(id) {
    if (typeof id !== "string" || !ID_RE.test(id)) return "";
    var encoded = encodeURIComponent(id);
    var embedUrl = SITE + "/embed/story/" + encoded;
    var storyUrl = SITE + "/story/" + encoded;
    return [
      '<iframe src="' + embedUrl + '" width="100%" height="' + HEIGHT + '" style="border:0;max-width:100%" title="Coverage split by NeutralWire" loading="lazy"></iframe>',
      '<p style="margin:6px 0 0;font:12px/1.4 system-ui,sans-serif"><a href="' + storyUrl + '">Coverage split by NeutralWire</a></p>'
    ].join("\\n");
  }

  function resolve(raw) {
    if (typeof raw !== "string" || !raw.trim()) {
      return { id: null, snippet: "", error: "Paste a NeutralWire story URL or story id." };
    }
    var id = parseInput(raw);
    if (!id) {
      return { id: null, snippet: "", error: "That is not a NeutralWire story URL or story id." };
    }
    if (!ALLOWED.has(id)) {
      return { id: null, snippet: "", error: "That story is not in the current NeutralWire export." };
    }
    return { id: id, snippet: buildSnippet(id), error: "" };
  }

  window.NeutralWireEmbedDocs = { resolve: resolve, buildSnippet: buildSnippet, parseInput: parseInput };

  var root = document.getElementById("embed-docs-builder");
  if (!root) return;
  var input = document.getElementById("embed-story-input");
  var output = document.getElementById("embed-snippet");
  var error = document.getElementById("embed-error");
  var copy = document.getElementById("embed-copy");
  if (!input || !output || !error || !copy) return;
  var copiedTimer = 0;

  function update() {
    var result = resolve(input.value);
    output.textContent = result.snippet;
    error.textContent = result.error;
    error.hidden = !result.error;
    copy.disabled = !result.snippet;
    input.setAttribute("aria-invalid", result.error ? "true" : "false");
    root.setAttribute("data-valid", result.id ? "true" : "false");
    if (copiedTimer) {
      clearTimeout(copiedTimer);
      copiedTimer = 0;
    }
    copy.textContent = "Copy snippet";
  }

  input.addEventListener("input", update);
  copy.addEventListener("click", function () {
    var text = output.textContent || "";
    if (!text) return;
    function done() {
      copy.textContent = "Copied";
      if (copiedTimer) clearTimeout(copiedTimer);
      copiedTimer = setTimeout(function () {
        copy.textContent = "Copy snippet";
      }, 2000);
    }
    function fallback() {
      try {
        var range = document.createRange();
        range.selectNodeContents(output);
        var selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        var ok = document.execCommand && document.execCommand("copy");
        copy.textContent = ok ? "Copied" : "Press Ctrl+C to copy";
        if (ok) {
          if (copiedTimer) clearTimeout(copiedTimer);
          copiedTimer = setTimeout(function () {
            copy.textContent = "Copy snippet";
          }, 2000);
        }
      } catch (e) {
        copy.textContent = "Press Ctrl+C to copy";
      }
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, fallback);
      } else {
        fallback();
      }
    } catch (e) {
      fallback();
    }
  });

  update();
})();`
}
