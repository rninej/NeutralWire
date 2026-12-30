# NeutralWire

**See how left, centre and right outlets spin the same story — side by side.**

Translations: [العربية](docs/README.ar.md) · [Deutsch](docs/README.de.md) · [Español](docs/README.es.md) · [Italiano](docs/README.it.md) · [한국어](docs/README.ko.md) · [简体中文](docs/README.zh.md) · [Português](docs/README.pt.md) · [日本語](docs/README.ja.md) · [اردو](docs/README.ur.md) · [Türkçe](docs/README.tr.md)

[![Live site](https://img.shields.io/badge/live-neutralwire.org-blue)](https://neutralwire.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![CI](https://github.com/rninej/NeutralWire/actions/workflows/ci.yml/badge.svg)](https://github.com/rninej/NeutralWire/actions/workflows/ci.yml)
[![Listed on Open Source Alternative](https://img.shields.io/badge/listed%20on-opensourcealternative.dev-1f6f43)](https://opensourcealternative.dev/)
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-rninej-neutralwire-aa224412/badge.svg)](https://www.tensorblock.co/mcp/servers/github-rninej-neutralwire-aa224412)


NeutralWire groups the day's news into stories. For each story, it shows how
left-leaning, centre and right-leaning outlets cover it, with a lean
distribution bar. Read the news without an account. Every feature is free.
There are no ads, no paywalls and no payments.

Live at **[neutralwire.org](https://neutralwire.org)**. Read
[how it works](https://neutralwire.org/about) for the sources, the grouping and
the outlet labels.

![NeutralWire home page](docs/screenshots/home.jpg)

## Features

- **One story, many outlets.** Clusters the same event across sources and shows
  each outlet's coverage side by side.
- **Lean bar.** A blue / grey / red bar shows the left, centre and right share
  for each story.
- **All free, no account needed for reading.** News, categories, search, story
  pages, themes and country detection work without sign-up.
- **Optional account.** Sync settings, API keys and the email digest across
  devices.
- **Auto country detection.** Shows local news based on your country.
- **Themes and PWA.** Many light/dark themes; installs as a Progressive Web App.
- **Web Push.** Optional notifications for new stories.
- **Public visit counter.** `/stats` shows page views this month, today and all
  time, counted without cookies or personal data.

![Monthly users page](docs/screenshots/stats.jpg)

## Open data

The site's open data is free to reuse under CC BY 4.0. The code is under MIT.

- [Open data page](https://neutralwire.org/data) explains the fields, the
  licence, and what the outlet rating means.
- [open-data.json](https://neutralwire.org/data/open-data.json) is the full
  dataset as one plain JSON file.
- [neutralwire-open-data on Hugging Face](https://huggingface.co/datasets/neutralwire/neutralwire-open-data)
  has the same dataset as `open-data.json`, plus `outlets.csv` and `stories.csv`
  for spreadsheets and tools.
- [left-centre-right demo on Hugging Face](https://huggingface.co/spaces/neutralwire/left-centre-right)
  is a free static app that searches the stories and shows each story's left,
  centre and right outlets.

Cite this dataset: Jain, Arnav (2026). NeutralWire open data: outlet left, centre and right labels with story coverage (December 2026). [Zenodo](https://zenodo.org/records/25737933). https://doi.org/10.5281/zenodo.25737933 (CC BY 4.0)

## How it works

1. News is collected from public sources (GDELT, RSS feeds, news APIs).
2. Stories are clustered by topic and ranked for quality and coverage.
3. Outlets are rated left, centre or right; the coverage bar is built per story.
4. Data is stored in Firebase Realtime Database. Server routes authenticate with
   a Google service account; database rules deny public reads and writes.
5. The app is a Next.js App Router PWA, exported to static HTML and served
   from GitHub Pages.

The plain-English version of these steps is at
[neutralwire.org/about](https://neutralwire.org/about).

**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · shadcn/ui ·
Framer Motion · Firebase RTDB · Web Push · PWA

**Hosting:** the public site at neutralwire.org is a static export on GitHub
Pages. `.github/workflows/refresh-static.yml` refreshes the news data, builds
the export and deploys it every 3 hours, then pings IndexNow. Static files cost
nothing to serve. Features that need a server (accounts, web push, AI
summaries, custom topics) only run in a self-hosted deployment with the
secrets set. Visit counts work on the static site through GoatCounter.

## AI agents: MCP server and skill

A local MCP server and an agent skill let Claude Code, Codex, Cursor and other
AI agents ask NeutralWire about news coverage and bias. The server is stdio,
has no dependencies and needs no API key. It reads the site's static JSON.

- [mcp/README.md](mcp/README.md) — tools, copy-paste setup for Claude Code,
  Codex and Cursor, and example prompts.
- [skill/neutralwire/SKILL.md](skill/neutralwire/SKILL.md) — agent skill file.
- Quick start: `claude mcp add neutralwire -- node /path/to/NeutralWire/mcp/server.mjs`
  or `claude mcp add neutralwire -- npx -y github:rninej/NeutralWire`.
- Tools: `find_story`, `compare_coverage`, `outlet_bias`, `blindspots`.
- Glama listing: [glama.ai/mcp/servers/rninej/NeutralWire](https://glama.ai/mcp/servers/rninej/NeutralWire)
  [![NeutralWire MCP server on Glama](https://glama.ai/mcp/servers/rninej/NeutralWire/badges/score.svg)](https://glama.ai/mcp/servers/rninej/NeutralWire)

Bias labels are NeutralWire's own ratings; read
[neutralwire.org/method](https://neutralwire.org/method/).

## Browser extension

Read any news article on the web and see how left, centre and right outlets
cover it, without leaving the page. The extension reads only the article you
are on, keeps no history and sends nothing to a server. Install page:
[neutralwire.org/extension](https://neutralwire.org/extension). Source, privacy
notes and build steps: [extension/README.md](extension/README.md).

## Run locally

```bash
git clone https://github.com/rninej/NeutralWire.git
cd NeutralWire
bun install
bun run dev        # http://localhost:3000
```

Checks:

```bash
bun run lint
bunx tsc --noEmit
bun run build      # needs VAPID_PRIVATE_KEY in the environment (any valid key)
```

`bun run build` type-checks and fails on type errors. Generate a local push key
with `node scripts/generate-vapid.js`.

For Firebase-backed routes, set one of `FIREBASE_SERVICE_ACCOUNT`,
`FIREBASE_SERVICE_ACCOUNT_BASE64` or `GOOGLE_APPLICATION_CREDENTIALS`. Admin
routes need `ADMIN_PASSWORD_HASH` (SHA-256 hex). Missing secrets fail closed.
See [CONTRIBUTING.md](CONTRIBUTING.md) for the full list.

## How to contribute

1. Read [CONTRIBUTING.md](CONTRIBUTING.md).
2. Pick an issue labelled [`good first issue`](https://github.com/rninej/NeutralWire/labels/good%20first%20issue)
   or [`help wanted`](https://github.com/rninej/NeutralWire/labels/help%20wanted).
3. Make a small, focused pull request. CI runs install, lint, typecheck and build.

Ideas and plans for 2027 are in [ROADMAP.md](ROADMAP.md).

## Contributors

- [@Poda204](https://github.com/Poda204) added [bot detection tests](https://github.com/rninej/NeutralWire/pull/16),
  [same-origin checks for visit counts](https://github.com/rninej/NeutralWire/pull/17),
  [Stats and Privacy links in the footer](https://github.com/rninej/NeutralWire/pull/18),
  the [API reference](https://github.com/rninej/NeutralWire/pull/19),
  [troubleshooting tips](https://github.com/rninej/NeutralWire/pull/20) and
  the [Arabic quick start](https://github.com/rninej/NeutralWire/pull/21).
- [@Song-d-s](https://github.com/Song-d-s) wrote the [Korean quick start](https://github.com/rninej/NeutralWire/pull/46).
- [@MalcolmChen97](https://github.com/MalcolmChen97) wrote the [Simplified Chinese quick start](https://github.com/rninej/NeutralWire/pull/47).
- [@sahithib20](https://github.com/sahithib20) wrote the [German quick start](https://github.com/rninej/NeutralWire/pull/52).
- [@mantrinay](https://github.com/mantrinay) wrote the [guide to adding a news outlet](https://github.com/rninej/NeutralWire/pull/53).
- [@5himq](https://github.com/5himq) wrote the [Japanese quick start](https://github.com/rninej/NeutralWire/pull/54).
- [@zaiduuxd](https://github.com/zaiduuxd) wrote the [Urdu](https://github.com/rninej/NeutralWire/pull/55),
  [Italian](https://github.com/rninej/NeutralWire/pull/57) and [Spanish](https://github.com/rninej/NeutralWire/pull/58) quick starts,
  the [support guide](https://github.com/rninej/NeutralWire/pull/64), the [FAQ](https://github.com/rninej/NeutralWire/pull/68)
  and the [testing section](https://github.com/rninej/NeutralWire/pull/59) in CONTRIBUTING.
- [@TariQMah](https://github.com/TariQMah) wrote the first [unit tests for the stats formatting helpers](https://github.com/rninej/NeutralWire/pull/60)
  (`bun test`, 5 tests, bad input covered).

## Project docs

- [docs/API.md](docs/API.md) — public read endpoints and RSS feed reference.
- [docs/ADDING_SOURCES.md](docs/ADDING_SOURCES.md) — how to add a news outlet.
- [CONTRIBUTING.md](CONTRIBUTING.md) — run locally, make a change, open a PR.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) — Contributor Covenant.
- [SECURITY.md](SECURITY.md) — report a vulnerability privately.
- [ROADMAP.md](ROADMAP.md) — 2027 targets and milestones.
- [CHANGELOG.md](CHANGELOG.md) — release notes.
- [LICENSE](LICENSE) — MIT License, copyright rninej.

## Search engines

- **IndexNow** tells **Bing, Yandex, Seznam and Naver** about new or changed
  story pages. The key file is `public/cea575ad3a77752b0b469f0e7c57acd3.txt`
  (32 hex chars) and is served at
  `https://neutralwire.org/cea575ad3a77752b0b469f0e7c57acd3.txt`.
- The ping runs in GitHub Actions only, never at request time. The last step of
  `.github/workflows/refresh-static.yml` runs
  `node scripts/indexnow-ping.mjs --since HEAD~1` after it pushes refreshed
  static data. The script POSTs the changed story URLs (and the two landing
  pages if their source changed) to `https://api.indexnow.org/indexnow`.
  HTTP 200 or 202 means accepted.
- To ping by hand: `node scripts/indexnow-ping.mjs --urls /story/<id> --dry-run`
  first, then run it without `--dry-run`.
- `/sitemap.xml` lists the home page, the static pages, the two landing pages
  (`/free-ground-news-alternative`, `/compare-left-centre-right-news`),
  category pages and up to 100 recent stories. `public/robots.txt` points at
  `/sitemap.xml` and `/news-sitemap.xml`.
- Story pages set a canonical URL (`/story/<id>`) and use
  `/share/story/<id>.png` as the first `og:image`. Those PNG files are built
  by `scripts/generate-share-cards.mjs` during `prebuild`.

## Visitor count setup

`/stats` uses [GoatCounter](https://www.goatcounter.com/), a free cookieless
counter. To switch it on:

1. Create a GoatCounter site for `neutralwire.org` and copy its site code
   (the `MYCODE` part of `https://MYCODE.goatcounter.com`).
2. In the GoatCounter site settings, turn on **Allow adding visitor counts on
   your website**.
3. In GitHub, open the repository **Settings → Secrets and variables →
   Actions → Variables** and add a variable named
   `NEXT_PUBLIC_GOATCOUNTER_CODE` with the site code as its value.

Until this variable is set, `/stats` shows a clear notice and no numbers. The
next 3-hourly build picks up the value. No server and no Vercel are needed.

## Push and email digest scheduler

Push briefings and the email digest run from `.github/workflows/notifications.yml`
with `scripts/send-notifications.ts`, using the shared code in `src/lib`. No
server route and no Vercel are needed.

- **cron-job.org:** create one POST job to
  `https://api.github.com/repos/rninej/NeutralWire/actions/workflows/notifications.yml/dispatches`
  with headers `Authorization: Bearer <TOKEN>`,
  `Accept: application/vnd.github+json`,
  `X-GitHub-Api-Version: 2022-11-28`, `Content-Type: application/json`, and body
  `{"ref":"main","inputs":{"dry_run":"false","job":"all"}}`.
- **Token:** a fine-grained GitHub token for `rninej/NeutralWire` only, with
  repository permission **Actions: Read and write**.
- **Dry run:** set `"dry_run":"true"` in the body, or run
  `npx --yes tsx scripts/send-notifications.ts --dry-run` locally.
- **Actions secrets for real sends:** `FIREBASE_SERVICE_ACCOUNT`,
  `VAPID_PRIVATE_KEY` (web push) and `RESEND_API_KEY` (email digest). Optional
  keys: `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`.
- The workflow also has a 30-minute cron fallback and a manual
  `workflow_dispatch` trigger. Duplicate triggers are safe: device slot marks,
  global sent history and digest sent-history stop a story being sent twice.

## Operations

- `/about` — sources, story groups, outlet labels and the licence.
- `/extension` — install page for the browser extension.
- `/stats` — public page-view counter (from GoatCounter).
- `/privacy` — privacy policy.
- `/debug` — password-gated operations console (analytics, flags, push, mesh).
- `src/app/api/v1/feed` — public feed API.
- Firebase rules live in `database.rules.json`; deploy with
  `firebase deploy --only database`.
