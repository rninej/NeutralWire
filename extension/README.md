# NeutralWire browser extension

Read an article anywhere on the web. Click the NeutralWire icon. The popup
shows how left, centre and right outlets cover the same story, with outlet
counts, a lean bar and headlines. If NeutralWire does not cover the story yet,
the popup opens a NeutralWire search for the page title.

It works in Chrome, Edge and Firefox from one codebase. Plain JavaScript, no
build step, no dependencies.

| Matched story | No match |
| --- | --- |
| ![Popup with a matched story](screenshots/popup-matched.png) | ![Popup with no match](screenshots/popup-unmatched.png) |

Install page: <https://neutralwire.org/extension>.

## What it does

- Reads the active tab's URL and title when you open the popup.
- Looks for the story in the static snapshot files the site already publishes:
  `https://neutralwire.org/data/manifest.json` and
  `https://neutralwire.org/data/news/<room>.json`. These are static CDN files.
  The extension calls no API route and no server function.
- Matches first by the exact article link (normalised, query and hash removed),
  then by a close title match (word overlap of at least 0.72 against outlet
  headlines and story titles in the snapshot).
- When matched, shows the story's left / centre / right counts, a lean bar, up
  to four headlines per side, and a link to
  `https://neutralwire.org/story/<id>`.
- When not matched, shows a **Compare this story on NeutralWire** button that
  opens `https://neutralwire.org/search?q=<encoded title>`.
- Caches the snapshot in `browser.storage.local` (about 2 MB) and reuses it
  offline. It downloads a new snapshot at most once every 24 hours. After a
  failed first download it tries again after 10 minutes.
- Options page with one switch: show a small green dot on the toolbar icon when
  the current tab's story is covered. Default: on.

### Privacy and permissions

- Requests go only to `neutralwire.org` (about 87 static files, about 2.3 MB
  compressed). There is no content script, no cookie access, no analytics, no
  tracking and no remote code.
- `tabs`: reads the active tab's URL and title to find the story, and sets the
  badge for each tab. Chrome shows this as "Read your browsing history"; the
  extension never stores or sends tab data anywhere.
- `storage`, `unlimitedStorage`: keeps the snapshot and the badge setting on
  the device.
- Host permission for `https://neutralwire.org/*`: reads the static snapshot
  files.

### Files

```
extension/
  manifest.json    MV3 manifest (Chrome, Edge and Firefox)
  background.js    Service worker / Firefox event page: snapshot refresh + badge
  popup.html/.js   The popup
  options.html/.js Options page (badge switch)
  ui.css           Styles for popup and options (light and dark)
  lib/core.js      Shared code: snapshot download and cache, story matching
  icons/           icon.svg source and 16/32/48/128/512 PNGs
  screenshots/     Popup screenshots shown above
```

Chrome and Edge run `background.service_worker`. Firefox does not support a
service worker in MV3, so the same manifest also lists `background.scripts`;
Chrome ignores `scripts` (Chrome 121+) and Firefox ignores `service_worker`
(Firefox 121+). Chrome loads `lib/core.js` with `importScripts`; Firefox loads
it from the `scripts` list.

## Site change in this repo (small)

The site had no URL for search: `/search` returned 404 and the page ignored a
`?q=` parameter. The extension links to `https://neutralwire.org/search?q=<title>`,
so this repo includes two small changes:

1. `vercel.json`: rewrite `/search` to `/` (Vercel passes the query string
   through).
2. `src/app/page-client.tsx`: on mount, read `?q=` and open the search bar with
   the query filled. Search stays client-side and costs no server work.

Deploy the site with these changes before you publish the extension. Without
them, the Compare button opens a 404 page. After the deploy, open
`https://neutralwire.org/search?q=test` once: the search bar should be open
with `test` in it.

## Load it unpacked (for testing)

### Chrome (version 121 or later)

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked**.
4. Select this `extension` folder (the one that contains `manifest.json`).
5. Pin **NeutralWire** from the puzzle-piece menu. Click it on any article.

### Edge (version 121 or later)

1. Open `edge://extensions`.
2. Turn on **Developer mode** (left side).
3. Click **Load unpacked**.
4. Select this `extension` folder.
5. Pin the icon from the toolbar and click it on any article.

### Firefox (version 142 or later)

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…**.
3. Select `extension/manifest.json`.
4. Click the NeutralWire icon in the toolbar.

A temporary add-on goes away when Firefox closes. To keep it, sign it on AMO
(below). To check the manifest for AMO first:

```bash
cd extension
npx web-ext lint --source-dir .
```

This reports 0 errors. The one warning, `background.service_worker` is ignored
by Firefox, is expected: Firefox uses `background.scripts` instead.

## Make the upload file

The stores want a `.zip` with `manifest.json` at the top level, not inside a
folder. Run this from the repo root; it writes the zip outside `extension/`.
Do not commit the zip (the folder's `.gitignore` also blocks `*.zip`).

```bash
cd extension
zip -r ../neutralwire-extension.zip \
  manifest.json background.js \
  popup.html popup.js options.html options.js ui.css lib icons
```

The same zip works for Edge and for Firefox AMO.

## Publish to the Edge Add-ons store (free)

1. Create a free Microsoft Partner Center account:
   <https://partner.microsoft.com/dashboard/microsoftedge/public/login>.
   Edge Add-ons has no registration fee.
2. Make the zip with the command above.
3. In Partner Center, open **Microsoft Edge** and click **New extension** (or
   **Create new extension**), then upload the zip.
4. Fill in the listing:
   - Name: `NeutralWire — Left, Centre, Right`
   - Category: News. Language: English.
   - Privacy policy URL: `https://neutralwire.org/privacy`
   - Store logo: `icons/icon-128.png` (or `icons/icon-512.png`).
   - Screenshots: `screenshots/popup-matched.png` and
     `screenshots/popup-unmatched.png`.
5. In the privacy and permissions section, say: the extension does not collect
   or sell personal data; it reads the static snapshot files on
   `neutralwire.org` at most once a day, stores them on the device, and contacts
   no other host. Explain `tabs` as "needed to read the current tab's URL and
   title and to set the toolbar badge".
6. Submit. Certification is free and usually takes up to 7 business days.

## Publish to Firefox AMO (free)

1. Make the zip with the command above.
2. Sign in at the Add-ons Developer Hub: <https://addons.mozilla.org/developers/>
   with a free Mozilla account, and set a display name.
3. Click **Submit a New Add-on**. Choose **On this site** for a public listing,
   or **On your own** for an unlisted, self-distributed signed add-on.
4. Upload the zip. You do not need to upload source code: the JavaScript is not
   minified or bundled. If AMO asks, the build is "none — files shipped as-is".
5. Fill in the listing: name, summary, description, category, licence (MIT),
   privacy policy URL `https://neutralwire.org/privacy`, and the two screenshots.
6. Submit. Mozilla validates and signs the add-on. Listed add-ons usually pass
   review in a few hours to a few days.

The manifest is already set up for AMO:

- `browser_specific_settings.gecko.id` is `extension@neutralwire.org`.
- `browser_specific_settings.gecko.data_collection_permissions` is
  `{ "required": ["none"] }` (required for new AMO submissions since November
  2025; the extension transmits nothing).
- `strict_min_version` is `142.0` (Firefox 142 added Android support for the
  data collection declaration).

### Chrome Web Store (optional)

Chrome needs no store listing to load the extension unpacked. If you later want
a public Chrome listing, the same zip works. The Chrome Web Store charges a
one-time US$5 developer fee.

## Run it on a new machine

1. Load the folder unpacked as above.
2. Open any article that NeutralWire covers. The popup shows the split.
3. Open any page NeutralWire does not cover. The popup shows the Compare button.
4. Disconnect the network and open the popup on a covered article. It still
   works from the last snapshot. When the cached snapshot is more than a day
   old (so a refresh was due and failed), the header says "Offline copy".
