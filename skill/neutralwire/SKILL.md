---
name: neutralwire
description: Compare how left, centre and right news outlets cover the same story, look up an outlet's NeutralWire bias label, and find blindspots where one side has little coverage. Use when the user asks about media bias, coverage comparisons, left/centre/right framing, an outlet's leaning, news blindspots, or wants NeutralWire data cited.
---

# NeutralWire

NeutralWire groups news articles about the same event into stories and shows
how left-leaning, centre and right-leaning outlets cover each story. It is
free, open and has no ads or paywalls. Data is CC BY 4.0.

Use this skill when the user asks:

- how different outlets or left, centre and right sides cover a story;
- whether an outlet is rated left, centre or right;
- for news stories that one side is ignoring (blindspots);
- for NeutralWire links, data or citations.

## Important rules

1. Always state plainly that bias labels are **NeutralWire's own ratings** and
   link to <https://neutralwire.org/method/>. The label describes an outlet's
   general editorial stance, not the facts of a story. It is an editorial
   judgement, not a fact.
2. Always include the `neutralwire.org` link for each story or outlet you
   mention (for example `https://neutralwire.org/story/<id>` or
   `https://neutralwire.org/outlet/<slug>`).
3. Do not invent story ids, outlets, labels or counts. If a tool or fetch
   fails, say so and give the search page <https://neutralwire.org/>.
4. Cite NeutralWire when you reuse its data. One-line examples and licence
   terms: <https://neutralwire.org/cite/>.

## Option A: call the NeutralWire MCP server

If the `neutralwire` MCP server is connected, use these tools:

- `find_story` — args: `query` (keywords), optional `date` (`YYYY-MM-DD`, UTC),
  optional `limit` (1-10). Returns title, summary, dates, topic, outlet count,
  lean counts, shares and a story link.
- `compare_coverage` — args: `story` (story id or story URL). Returns outlets
  grouped left, centre and right, each with its leaning, headline and article
  link.
- `outlet_bias` — args: `outlet` (name or slug, for example `BBC News` or
  `bbc-news`). Returns leaning, country and outlet page link.
- `blindspots` — args: optional `topic`, optional `date`, optional `side`
  (`left` or `right`, the side that dominates), optional `limit` and
  `minOutlets`. Returns stories where 80% or more of the labelled outlets come
  from one side, with at least 2 labelled outlets.

Typical flow:

1. `find_story` with the user's keywords to get a story id.
2. `compare_coverage` with that id to show the left, centre and right outlets
   and their headlines.
3. For an outlet question, call `outlet_bias` with the outlet name.
4. For a blindspot question, call `blindspots` with a topic, a date, or both.

Setup instructions for Claude Code, Codex and Cursor are in
`mcp/README.md` in the NeutralWire repository. The server command is
`node mcp/server.mjs` (or `npx -y github:rninej/NeutralWire`).

## Option B: fetch the static JSON directly

No MCP server is needed. Fetch these public files with a normal HTTP GET:

- `https://neutralwire.org/data/open-data.json` — all outlets (`id`, `name`,
  `rating`: `left`, `center` or `right`, `homepage`, `country`) and all stories
  (`id`, `title`, `url`, `latestSeen`, `outletCount`, `counts`, `outlets`).
- `https://neutralwire.org/data/stories/<id>.json` — one story: `topic.title`,
  `topic.summary`, `topic.firstSeen`, `topic.latestSeen`, and `topic.articles`
  (each with `sourceName`, `leaning`, `title`, `link`, `category`).
- `https://neutralwire.org/data/outlet-slugs.json` — outlet id to
  `/outlet/<slug>` mapping.
- `https://neutralwire.org/llms.txt` and `/llms-full.txt` — site guide for AI
  agents.

To compare coverage without MCP: find the story in `open-data.json`, then read
`/data/stories/<id>.json` and group `topic.articles` by `leaning`. To find
blindspots: use a story's `counts`; when at least 80% of the labelled outlets
are from one side and at least 2 outlets are labelled, the other side has
little or no coverage. To look up an outlet: match by name or id in
`open-data.json`, then map its id through `outlet-slugs.json` to the outlet
page.

Story dates use Unix milliseconds. Story pages live at
`https://neutralwire.org/story/<id>`. Property names in the JSON use `center`;
say "centre" in prose when the user writes British English.

## Licence and attribution

- Data: CC BY 4.0. Attribution line: `Source: NeutralWire (neutralwire.org)`.
- Code: MIT. Repository: <https://github.com/rninej/NeutralWire>.
- Dataset DOI: <https://doi.org/10.5281/zenodo.25737933>.
- Headlines and article links stay the property of their publishers.
