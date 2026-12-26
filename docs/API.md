# Public API Reference

Reference for NeutralWire's public read endpoints and visitor stats endpoint, matching the route handlers in `src/app/api/` and `src/app/feed.xml/route.ts`.

All example URLs below assume `https://neutralwire.org` (replace with `http://localhost:3000` when running locally).

---

## Summary

| Endpoint | Method | Access | Purpose |
| --- | --- | --- | --- |
| `/api/stats` | `GET` | Public | Current month and all-time unique visitor totals |
| `/api/stats` | `POST` | Public (same-origin browser ping) | Record one visit for the current month and return stats |
| `/api/news` | `GET` | Public | Aggregated story feed by category/topic |
| `/api/v1/feed` | `GET` | API key (`Authorization: Bearer` or `?key=`) | Versioned JSON feed for built-in and custom topics |
| `/feed.xml` | `GET` | Public | RSS 2.0 feed of the top wire (`30` items max) |

---

## `GET /api/stats`

- **URL:** `/api/stats`
- **Method:** `GET`
- **Access:** Public (no API key or admin auth required)
- **Query parameters:** None
- **Caching:** `Cache-Control: public, s-maxage=86400, stale-while-revalidate=604800`

Returns the current UTC month's unique visitor count and the all-time total without recording a visit.

### Example request

```bash
curl https://neutralwire.org/api/stats
```

### Example response

```json
{
  "month": "2026-12",
  "monthLabel": "December 2026",
  "monthlyVisitors": 42,
  "totalVisitors": 318,
  "updatedAt": "2026-12-24T08:00:00.000Z"
}
```

---

## `POST /api/stats`

- **URL:** `/api/stats`
- **Method:** `POST`
- **Access:** Public (first-party same-origin browser ping; crawler user agents and cross-site or originless `POST` requests return current stats without incrementing)
- **Query parameters:** None
- **Caching:** `Cache-Control: no-store`

Records at most one visit per visitor per UTC month (using a salted SHA-256 hash of month, IP address, and `User-Agent` — see `src/lib/stats.ts`) and returns the same JSON shape as `GET /api/stats`.

### Example request

```bash
curl -X POST https://neutralwire.org/api/stats \
  -H "Origin: https://neutralwire.org"
```

### Example response

```json
{
  "month": "2026-12",
  "monthLabel": "December 2026",
  "monthlyVisitors": 43,
  "totalVisitors": 319,
  "updatedAt": "2026-12-24T08:00:00.000Z"
}
```

---

## `GET /api/news`

- **URL:** `/api/news`
- **Method:** `GET`
- **Access:** Public (no API key or admin auth required)
- **Caching:** `Cache-Control: public, s-maxage=3600, stale-while-revalidate=86400` (personalized responses use `private, max-age=30`)

Returns aggregated topics (`TopicArticle[]`) for a news category or custom subtopic.

### Query parameters

| Parameter | Default | Range / Values | Description |
| --- | --- | --- | --- |
| `category` | `'relevant'` | Built-in (`top`, `world`, `politics`, `business`, `technology`, `science`, `health`, `sports`, etc.), virtual (`relevant`, `mycountry`), `blindspots`, or `custom:<topicId>` | Category or custom subtopic feed to return |
| `limit` | `24` | `5`–`40` | Maximum number of topics returned |
| `minCoverage` | `1` | `1`–`8` | Minimum covering sources per topic |
| `offset` | `0` | `>= 0` | Number of leading topics to skip for pagination |
| `slim` | unset (`0`) | `'1'` | When `'1'`, strips per-source `articles` arrays to shrink the payload |
| `country` | `''` (auto-detected) | Country code | Overrides server country detection for virtual categories |
| `personalize` | unset | Visitor device id | Optional profile id used for personalized ranking (disables shared CDN caching) |

### Example request

```bash
curl "https://neutralwire.org/api/news?category=world&limit=5&slim=1"
```

### Example response

```json
{
  "category": "world",
  "country": "",
  "countryName": "",
  "topics": [
    {
      "topicId": "example-topic-id",
      "title": "Sample neutral headline",
      "summary": "Neutral summary across sources.",
      "category": "world",
      "articles": []
    }
  ],
  "cached": true,
  "fresh": true,
  "refreshing": false,
  "sourceCount": 42,
  "articleCount": 180,
  "fetchedAt": "2026-12-24T07:55:00.000Z",
  "staleMs": 0,
  "cacheTtlMs": 1800000,
  "ms": 14,
  "personalized": false
}
```

---

## `GET /api/v1/feed`

- **URL:** `/api/v1/feed`
- **Method:** `GET`
- **Access:** Public developer API — requires any valid account API key (`Authorization: Bearer nw_...` or `?key=nw_...`; missing/invalid keys return HTTP `401`)
- **Caching:** `Cache-Control: public, s-maxage=3600, stale-while-revalidate=86400`

### Query parameters

| Parameter | Default | Range / Values | Description |
| --- | --- | --- | --- |
| `topic` | `'top'` | `top`, `world`, `politics`, `business`, `technology`, `science`, `health`, `sports`, or a custom subtopic id (`custom:` prefix stripped) | Built-in category or custom subtopic id |
| `limit` | `20` | `5`–`40` | Maximum number of topics returned |
| `slim` | unset (`0`) | `'1'` | When `'1'`, replaces each topic's `articles` array with `[]` |
| `key` | unset | `nw_...` | API key alternative when `Authorization: Bearer` header is not sent |

### Example request

```bash
curl "https://neutralwire.org/api/v1/feed?topic=technology&limit=5&slim=1" \
  -H "Authorization: Bearer nw_your_api_key"
```

### Example response (`200 OK`)

```json
{
  "ok": true,
  "topic": "technology",
  "count": 1,
  "generatedAt": "2026-12-24T08:00:00.000Z",
  "topics": [
    {
      "topicId": "example-topic-id",
      "title": "Sample neutral headline",
      "summary": "Neutral summary across sources.",
      "category": "technology",
      "articles": []
    }
  ]
}
```

Error responses return `{ "ok": false, "error": "...", "hint": "..." }` with status `401` (missing or invalid API key) or `404` (unknown topic).

---

## `GET /feed.xml`

- **URL:** `/feed.xml`
- **Method:** `GET`
- **Access:** Public (no API key or admin auth required)
- **Query parameters:** None
- **Content-Type:** `application/rss+xml; charset=utf-8`
- **Caching:** static ISR route regenerated every 1 hour (`s-maxage=3600`), with an `ETag` response header (`"nw-feed-<updatedAt>"`). Served from the CDN cache without running a server function.

Emits an RSS 2.0 channel containing up to `30` (`MAX_ITEMS = 30`) topics from the `top` cache (`readCachedNews('top')`), each linking to `https://neutralwire.org/story/<topicId>` with a non-permalink GUID equal to `topicId`.

### Example request

```bash
curl https://neutralwire.org/feed.xml
```

### Example response

```xml
<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>NeutralWire</title>
    <link>https://neutralwire.org</link>
    <description>How left, centre and right outlets cover the SAME story — side by side. See the bias, spot the spin, decide for yourself.</description>
    <language>en</language>
    <lastBuildDate>Thu, 24 Dec 2026 07:55:00 GMT</lastBuildDate>
    <docs>https://www.rssboard.org/rss-specification</docs>
    <atom:link href="https://neutralwire.org/feed.xml" rel="self" type="application/rss+xml"/>
    <item>
      <title><![CDATA[Sample neutral headline]]></title>
      <link>https://neutralwire.org/story/example-topic-id</link>
      <guid isPermaLink="false">example-topic-id</guid>
      <pubDate>Thu, 24 Dec 2026 07:55:00 GMT</pubDate>
      <description><![CDATA[Neutral summary across sources. — compared across 6 outlets, left to right.]]></description>
    </item>
  </channel>
</rss>
```
