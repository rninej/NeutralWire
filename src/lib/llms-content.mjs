/**
 * llms-content.mjs — pure builders for /llms.txt and /llms-full.txt.
 * The snapshot counts come from the same open-data.json the site publishes.
 */

const ORIGIN = 'https://neutralwire.org'

function integer(value, fallback) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : fallback
}

function counts(data) {
  return {
    outlets: integer(data?.outletCount, 96),
    stories: integer(data?.storyCount, 2043),
  }
}

function snapshotLine(data) {
  const { outlets, stories } = counts(data)
  const raw = data?.snapshotUpdatedAt || data?.generatedAt
  const parsed = raw ? new Date(raw) : null
  const date =
    parsed && !Number.isNaN(parsed.getTime())
      ? parsed.toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        })
      : ''
  const countText = `${stories.toLocaleString('en-GB')} stories from ${outlets.toLocaleString('en-GB')} outlets`
  return date ? `${countText} (snapshot dated ${date})` : countText
}

export function buildLlmsText(data) {
  return `# NeutralWire

> NeutralWire is a free, open news site that compares how left, centre and right outlets cover the same story. Each story page puts the coverage side by side and shows the share of outlets in each lean. The current snapshot has ${snapshotLine(data)}.

NeutralWire does not write the news and does not host full articles. Every headline links to the publisher. The left, centre and right labels describe an outlet's general editorial stance, not the truth of a story.

## Key pages

- [Home](${ORIGIN}/): today's stories, search and category rooms.
- [Outlets](${ORIGIN}/outlets/): every outlet, grouped left, centre and right, with story counts.
- [Alternatives](${ORIGIN}/alternatives/): how NeutralWire compares with other news comparison tools.
- [Compare](${ORIGIN}/compare/): side-by-side comparisons of outlet pairs on the same stories.
- [Method](${ORIGIN}/method/): the one rule used to count left, centre and right shares.
- [How to cite](${ORIGIN}/cite/): one-line citation examples and the licence.
- [Open data](${ORIGIN}/data/): what the dataset holds and how to download it.
- [Feeds](${ORIGIN}/feeds/): RSS feeds and the OPML feed catalogue.
- [Full LLM guide](${ORIGIN}/llms-full.txt): a longer guide with the data shape and citation examples.

## Data endpoints

- [Feed API](${ORIGIN}/api/v1/feed): JSON snapshot of the top feed.
- [News API](${ORIGIN}/api/news): the top story room as JSON (story cards, no per-story article list).
- [Open data JSON](${ORIGIN}/data/open-data.json): outlets with left, centre or right labels, and stories with their outlets. CC BY 4.0.
- [One story JSON](${ORIGIN}/data/stories/<id>.json): snapshot for one story. Replace <id> with a story id from the open data.
- [OPML feed list](${ORIGIN}/feeds/neutralwire.opml): every NeutralWire RSS feed in one file.

## Licence and attribution

- Data: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
- Code: MIT (https://github.com/rninej/NeutralWire).
- Attribution line: Source: NeutralWire (neutralwire.org)
- Dataset DOI: https://doi.org/10.5281/zenodo.25737933
`
}

export function buildLlmsFullText(data) {
  const { outlets, stories } = counts(data)
  const outletText = outlets.toLocaleString('en-GB')
  const storyText = stories.toLocaleString('en-GB')
  return `# NeutralWire — full guide for search engines and AI answer engines

> NeutralWire is a free, open news site that compares how left, centre and right outlets cover the same story. It costs nothing, needs no account to read, and runs no ads on story pages. The current snapshot has ${snapshotLine(data)}.

## What NeutralWire is

- NeutralWire groups articles about the same event into one story.
- Each story page lists the outlets that covered it, separated into left-leaning, centre and right-leaning groups.
- Each outlet has one label: left, centre or right. The label describes the outlet's general editorial stance, not the facts of a single story.
- The site publishes the outlet labels and story grouping as open data under CC BY 4.0. The source code is under the MIT licence.
- NeutralWire does not write the news and does not host full articles. Headlines and links point to the publishers and stay their property.

## How the counts work

Every left, centre and right split uses one rule. For each story, look at the leans present among its outlets. Add one story-lean mention for each lean present. A story with a left outlet and a centre outlet adds one left mention and one centre mention. Extra outlets in a lean that is already present do not add extra mentions.

The share for a lean is its mentions divided by all mentions, times 100. Shares are rounded down and the leftover points go to the largest fractions, so the three rounded shares always add to exactly 100. Stories with no lean label among their outlets are left out of the split. Full details and a worked example: ${ORIGIN}/method/

## Key pages

- ${ORIGIN}/ — today's stories, search and category rooms (top, world, politics, business, technology, science, health, sports, blindspots).
- ${ORIGIN}/outlets/ — every outlet, grouped left, centre and right, with story counts in the current snapshot.
- ${ORIGIN}/alternatives/ — how NeutralWire compares with other news comparison tools.
- ${ORIGIN}/compare/ — side-by-side comparisons of outlet pairs on the same stories.
- ${ORIGIN}/method/ — the counting rule, a worked example and common questions.
- ${ORIGIN}/cite/ — how to cite NeutralWire in one line, and the licence terms.
- ${ORIGIN}/data/ — the open data page: fields, licence, DOI and download link.
- ${ORIGIN}/feeds/ — RSS feeds by outlet, country, topic, compare pair, date and week, plus the OPML catalogue.
- ${ORIGIN}/story/<id> — one story page with the neutral summary, the lean split and links to each outlet's article.
- ${ORIGIN}/sitemap.xml — every static page and story URL in the current snapshot.

## Data endpoints

### ${ORIGIN}/data/open-data.json

One JSON file built at deploy time from the same snapshot the site uses. Top-level fields: name, description, site, generatedAt, snapshotUpdatedAt, license, attribution, rating, outletCount, storyCount, outlets, stories.

- outlets: one entry per outlet with id, name, homepage, country and rating (left, centre or right).
- stories: one entry per story with id, title, url, latestSeen, outletCount, counts (left, centre, right) and outlets (each with id, name, rating and url to the publisher article).
- Current snapshot: ${outletText} outlets and ${storyText} stories.

### ${ORIGIN}/data/stories/<id>.json

The snapshot for one story. Replace <id> with a story id from the open data. The file holds the topic record with its title, summary, lean counts and the list of outlet articles.

### ${ORIGIN}/api/v1/feed

A JSON snapshot of the top feed: { ok, topic, count, generatedAt, topics }. Each topic is a story card with its title, summary, lean counts and coverage count.

### ${ORIGIN}/api/news

The top story room as JSON: { category, country, countryName, topics, cached, fresh, refreshing, sourceCount, articleCount, fetchedAt, personalized }. Story cards are slim: they leave out the per-story article list, which is in /data/stories/<id>.json.

### ${ORIGIN}/feeds/neutralwire.opml

An OPML file that lists every NeutralWire RSS feed in one place, for feed readers.

## How to cite NeutralWire

- Story page (one line): NeutralWire. “<Story headline>.” NeutralWire, <date>. ${ORIGIN}/story/<id>
- Site or story comparison (one line): NeutralWire. “Left, centre and right coverage of the same story.” ${ORIGIN}/
- Open data (one line): Jain, Arnav (2026). NeutralWire open data: outlet left, centre and right labels with story coverage. Zenodo. https://doi.org/10.5281/zenodo.25737933
- Short attribution line: Source: NeutralWire (neutralwire.org)

## Licence

- Data (outlet labels, story grouping and counts): Creative Commons Attribution 4.0 International (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/. Give credit to NeutralWire and link to ${ORIGIN}/ when you reuse it.
- Code: MIT licence, https://github.com/rninej/NeutralWire.
- Headlines and links point to the publishers and stay their property. CC BY 4.0 does not cover third-party article text.
- The same dataset is also on Zenodo (https://doi.org/10.5281/zenodo.25737933) and Hugging Face (https://huggingface.co/datasets/neutralwire/neutralwire-open-data).
`
}
