'use client'

import { useState } from 'react'
import { EMBED_HEIGHT, buildEmbedSnippet, parseStoryId } from '@/lib/embed'

export interface EmbedSuggestion {
  id: string
  title: string
}

export function EmbedTool({ suggestions }: { suggestions: EmbedSuggestion[] }) {
  const [input, setInput] = useState(suggestions[0]?.id || '')
  const [copied, setCopied] = useState(false)

  const id = parseStoryId(input)
  const snippet = id ? buildEmbedSnippet(id) : ''
  const pickedId = id && suggestions.some((s) => s.id === id) ? id : ''

  async function copySnippet() {
    if (!snippet) return
    try {
      await navigator.clipboard.writeText(snippet)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3 rounded-xl border border-border p-4">
        <div>
          <label
            htmlFor="embed-story-input"
            className="mb-1.5 block text-xs font-semibold"
          >
            Story URL or id
          </label>
          <input
            id="embed-story-input"
            type="text"
            value={input}
            onChange={(e) => {
              setInput(e.target.value)
              setCopied(false)
            }}
            placeholder="https://neutralwire.org/story/a1302iu8 or a1302iu8"
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        {suggestions.length > 0 ? (
          <div>
            <label
              htmlFor="embed-story-pick"
              className="mb-1.5 block text-xs font-semibold"
            >
              Or pick a recent story
            </label>
            <select
              id="embed-story-pick"
              value={pickedId}
              onChange={(e) => {
                if (e.target.value) setInput(e.target.value)
                setCopied(false)
              }}
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="">Select a story…</option>
              {suggestions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      <div>
        <h2 className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">
          Preview
        </h2>
        {id ? (
          <div className="overflow-hidden rounded-xl border border-border bg-background">
            <iframe
              key={id}
              src={`/embed/story/${encodeURIComponent(id)}`}
              width="100%"
              height={EMBED_HEIGHT}
              style={{ border: 0, maxWidth: '100%', display: 'block' }}
              title="NeutralWire story embed preview"
              loading="lazy"
            />
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground">
            Paste a story link from neutralwire.org or a story id to see the
            preview and get the embed code.
          </p>
        )}
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">
            Embed code
          </h2>
          <button
            type="button"
            onClick={copySnippet}
            disabled={!snippet}
            className="rounded-md border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            {copied ? 'Copied' : 'Copy embed code'}
          </button>
        </div>
        {snippet ? (
          <pre className="overflow-x-auto rounded-md border border-border bg-muted/50 px-3 py-2 text-xs">
            <code>{snippet}</code>
          </pre>
        ) : (
          <p className="text-xs text-muted-foreground">
            A valid story link or id is needed to build the snippet.
          </p>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          The iframe is 420px tall and includes a link back to the story on
          NeutralWire.
        </p>
      </div>
    </div>
  )
}
