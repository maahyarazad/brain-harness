# Contract: Addresses

All addresses are made and read in `web-client/src/studio/core/addresses.js`. No other file writes `/studio/…`, `/library/…` or `/wiki/…` with an id.

## 1. Pages

| Address | Shows |
|---|---|
| `/` and unknown ones | `/studio`, the query is kept |
| `/studio` | The Studio with Random (until Story 4: the sound visualizations as cards) |
| `/studio/<studio id>` `?c=` | The Studio with this visualization and the link's settings |
| `/studio/saved/<record id>` | A saved visualization: in the Studio with sound, else in the Library's viewer |
| `/studio?view=mine`, `/studio?view=apps` | My visualizations; Get the app (website only) |
| `/library` `?q=` `&category=` | The catalog of the 24 |
| `/library/<library id>` `?c=` | One of them |
| `/wiki`, `/wiki/<page id>` | The list; one explanation |
| `/playground`, `/studio/__thumbnails`, `/studio/__bench` | As today |

## 2. Led on, with `replaceState`

| From | To |
|---|---|
| `/studio/<library id>` `?c=…` | `/library/<library id>` with the same query |
| `/library/<studio id>` `?c=…` | `/studio/<studio id>` with the same query |
| `/studio/kaleidoscope` | `/studio/kaleidoscope-custom`, same query |
| `/studio?q=…`, `/studio?category=<library category>` | `/library` with the same query |
| `/studio?category=sync-audio-visual` | `/studio` |
| `/wiki/audio-<original>` | `/wiki/<original>#sound` |

An unknown id opens the section's first page with the message "That visualization doesn't exist." Nothing is led on twice.

## 3. Functions

- `sectionOf(entry)` → `"studio" | "library"`
- `addressOf(entry, { payload } = {})` → the address in its section, with `?c=` when there is a payload
- `wikiAddressOf(entry)` → `/wiki/<id>`, for the seven `/wiki/<original>#sound`
- `leadOn(path, search)` → `{ path, search, hash }`, the same when there is nothing to lead on. Pure
- `parseRoute(path, search)` → `{ page: "studio" | "library" | "wiki" | "mine" | "apps" | "saved", id, query, category, payload }`

`buildShareUrl` in `core/shareLink.js` uses `addressOf`.

## 4. Link previews (`build/openGraph.js`)

One file for each address, as today under `og/`: `studio`, `studio/<11>`, `library`, `library/<24>`, `studio/<24 old ids>`, `studio/kaleidoscope`, `wiki`, `wiki/<28>`. The pages of old addresses have the texts of the new one and name it as `canonical` and `og:url`. The apps get none of these files.

## 5. Header

Studio, Library, Wiki (from Story 2 on), My visualizations, Get the app. `aria-current="page"` on the section, also while a visualization of it is open. The viewer's way back is "← Library" in the Library. In the Studio there is none, because the pictures are there.
