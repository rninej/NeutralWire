# NeutralWire Roadmap

NeutralWire is free and open source. No ads, no paywalls, no data selling.
This roadmap lists the 2027 goals and how we will measure them.

## 2027 targets

| Goal | Target | How we measure it |
|---|---|---|
| GitHub stars | 500+ | GitHub repository stars |
| GitHub forks | 50+ | GitHub repository forks |
| Monthly visits | 1,000+ | Page views per month on `/stats` (from GoatCounter), counted without cookies |
| Outside contributors | 10+ people with a merged pull request | GitHub contributors list and merged PRs |
| Releases | 6+ | GitHub releases |
| Issue response time | Usually within one week | Time from issue open to the first maintainer reply |

## Milestones

### M1 — Measurable and ready for contributors (done in v1.1.0)

- Cookieless visit counter from GoatCounter on the public `/stats` page.
- Vercel Web Analytics stays on as a second view (it only counts after a visitor accepts cookies).
- README rewrite with screenshots, issue and pull request templates, code of conduct.
- CI on every push and pull request: install, lint, typecheck, build.
- Good first issues and `help wanted` issues for outside contributors.

### M2 — Easy local setup (target: Q1 2027)

- A local demo mode with sample data, so a contributor can run the full feed without Firebase keys.
- A smoke test script that checks the main routes and APIs.
- Clearer error messages when an environment variable is missing.

### M3 — Accessibility and performance (target: Q2 2027)

- Keyboard and screen-reader pass on the home feed, story view and settings.
- Lighthouse budget for the home page and story pages.
- Smaller client bundles on the home feed.

### M4 — More ways to read (target: Q3 2027)

- Translations for the main interface strings.
- More RSS sources and better topic clustering (contributions welcome).
- Public API docs for `/api/v1/feed`.

### M5 — Community and 1,000 monthly users (target: Q4 2027)

- 10+ outside contributors with merged pull requests.
- 500+ stars, 50+ forks, 6+ releases.
- Monthly users shown on `/stats` pass 1,000.

## How to help

Pick an issue labelled `good first issue` or `help wanted`. Read
[CONTRIBUTING.md](CONTRIBUTING.md) first. Small, focused pull requests are the
easiest to merge.
