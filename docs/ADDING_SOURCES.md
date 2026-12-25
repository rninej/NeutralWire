# Adding a news outlet

Outlets are listed in the `NEWS_SOURCES` array in
[`src/lib/news-sources.ts`](../src/lib/news-sources.ts).

## Shape of an entry

This is The Hindu, shortened to two of its feeds:

```ts
{
  id: 'the-hindu',
  name: 'The Hindu',
  homepage: 'https://www.thehindu.com',
  leaning: 'center',
  country: 'IN',
  feeds: [
    { url: 'https://www.thehindu.com/news/national/feeder/default.rss', category: 'top' },
    { url: 'https://www.thehindu.com/news/international/feeder/default.rss', category: 'world' },
  ],
},
```

- `id`: a unique slug.
- `name`: the outlet's display name.
- `homepage`: the outlet's website.
- `leaning`: `'left'`, `'center'` or `'right'`.
- `country`: country code of the originating outlet.
- `feeds`: public RSS URLs, each with a `category`. Use one listed in
  `CATEGORIES`, but not the computed `relevant` or `mycountry`.

## Where the lean label comes from

You set `leaning` by hand in the entry. The labels are roughly calibrated
against AllSides and Media Bias/Fact Check (MBFC) public ratings. They are
best-effort approximations, so say in your pull request what you based yours on.

[`src/lib/source-ratings.ts`](../src/lib/source-ratings.ts) is separate: it holds
MBFC **factuality** ratings keyed by domain, not the lean. An outlet with no
rating shows as "Unrated". Never make one up.

## Test that a feed loads

```bash
curl -sSL -o feed.xml -w '%{http_code}\n' 'https://www.thehindu.com/news/national/feeder/default.rss'
head -n 20 feed.xml
```

It should print `200`, and the file should show RSS or Atom XML (`<rss>` or
`<feed>`), not an HTML error page. Test every feed URL you add, then delete
`feed.xml`.
