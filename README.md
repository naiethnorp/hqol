<p align="center"><img src="docs/logo.svg" width="128" alt="HQoL logo"></p>

# HQoL

Your QoL H Tools.

A userscript (Tampermonkey) that replaces the gallery lists and the reader of supported sites with one gallery view and one reader that look and work the same everywhere. It shows each gallery's tags, page count, language and favorite status, lets you highlight galleries by tag, show only those, or blur or remove galleries by tag, and remembers where you stopped reading.

## Gallery view
- Cards with page count (📖), how many people favorited it (♥, where the site gives that), language, ♥ for your favorites, and highlight-tag chips (e.g. `N`, `C`); galleries with a hidden tag (`yaoi` by default) are blurred out, clear on hover, or removed; reading progress as `12/42` (`✓` when finished)
- Hover tooltip with every tag, grouped by namespace, plus a larger preview; on phones and other touch screens, an ⓘ button on each card opens the same as a bottom sheet
- Tag panel: highlight tags, hide tags, picked tags added through a search with suggestions from the loaded galleries (Enter highlights, Shift+Enter or ⊘ hides; click a picked tag to switch between highlight and hide, × to remove), language filter
- Author panel: the same for artists, groups and circles (highlight and hide lists, where one name matches all three, plus picked authors)
- Two modes: **All** (highlighted tags marked) and **Only** (just galleries with a highlighted tag); galleries with a hidden tag are blurred or removed (**Blur** / **Remove** button) in both
- Sort the loaded galleries: site order, highlighted first, favorites first, most favorited (where the site gives favorite counts), most or fewest pages
- Load more pages into the same view, optional infinite scroll (Settings)
- Page state (mode, ticked and hidden tags, blur / remove, pages loaded) is kept per tab in sessionStorage: reload or back restores it, the URL stays clean. The extra pages loaded come back only with Back/Forward (e.g. after opening a gallery); a reload or a link starts at one page again. Menu → "copy link with current view" gives a `#hqol=…` link for bookmarks; opening it restores the view and removes the anchor
- One-row toolbar on every screen: on narrower ones the stats get short and pages per load, settings and the site's view move into the ⋯ menu; on phones the labels become icons

## Reader
- The same full-window reader on every site's reader page; the site's reader is hidden underneath
- Single page (click or tap the left or right third to turn, the middle shows the bars) or a scrolling strip
- Fit width / height / original; left to right or right to left (the site's choice by default)
- Page grid (`g`), page slider, page number box. The bars stay out of the way: turning pages never shows them; they come up when the mouse goes to the top or bottom edge or on a tap in the middle, and hide again after 2 s (4 s on touch screens)
- On touch screens: swipe left or right to turn (only once a zoomed or wide page can't scroll further that way), swipe up from the bottom edge for the page grid and down to close it; while pinch-zoomed, swipes and taps don't turn pages; in the strip, scrolling down hides the bars and scrolling up brings them back
- ♥ adds or removes the favorite through the site's own endpoint
- Loads 20 pages ahead, 3 at a time, current page first. A chip (`▾ 14/20`) and a line under the slider show how many are ready; while the bars are hidden, a thin line stays at the bottom edge and small numbers stay in the corners: the page and total (`12 / 42`) top right, pages loaded ahead bottom right
- Remembers the last page read per gallery (on by default, Settings → Reader): opening a gallery at page 1 offers "Continue at page 12"
- The address bar follows the page (`replaceState`), so reload and bookmarks land on the same page and Back leaves the reader in one step
- A bot check at the reader's URL (one that asks you to click) is left alone; the reader mounts once the real page is there

## Everywhere
- Keyboard shortcuts. Lists: `h` all, `o` only, `x` blur / remove, `t` tags, `a` authors, `l` load, `←` `→` pages. Reader: `←` `→` `Space` `PageUp` `PageDown` `Home` `End`, `m` single/strip, `f` fit, `g` grid, `b`/`Esc` back to the gallery. Both: `v` switch view, `s` settings. Letter keys can be changed in Settings
- Settings: card size (Auto: small on narrow screens), theme, hover preview, highlight tags, hide tags, highlight authors and hide authors per site (text, emoji or a small image, a color, on/off; export / import), reader (mode, fit, direction, pages ahead, remember last page), gallery cache retention (IndexedDB), request delay, export / import
- Switch back to the site's own view at any time (`v` or the ⇄ button); HQoL falls back to it if a site changes and the adapter breaks
- Requests go through a per-site queue: spaced out, shared across tabs, paused on 429s. Nothing leaves the browser except requests to the site itself
- With the HQoL view off, a site's own reader gets sensible default reader settings when it has none

## Development
```bash
npm install
npm run dev     # rebuild dist/ on every change
npm test        # parsers, queue, stores, reader loader (Node test runner)
npm run build   # one-off build
npm run release # build and copy the userscript to release/
```

Dev loader: install `dist/hqol.dev.user.js` in Tampermonkey (open `file:///…/dist/hqol.dev.user.js`). It `@require`s `dist/hqol.user.js` from disk, so a page reload picks up every rebuild. Tampermonkey needs **Allow access to file URLs** (chrome://extensions → Tampermonkey → Details). Reinstall the stub only when the header changes (a new site, new grants).

Debug logging: settings → Debug logging, or `localStorage["hqol:debug"] = "1"` on the site. Only the setting also puts `window.hqol` (the app) on the page.

## Layout
```
src/
  core/      request queue, storage, settings, hooks, store, DOM helpers,
             gallery DB, tag DB, reading progress (readdb), reader page loader
  sites/     one adapter per site (+ common helpers)
  view/      shadow-DOM view: root, card, tooltip, area (toolbar/panel/grid), reader, settings, styles
  features/  area controller, reader controller, favorites, gallery page, shortcuts
  app.js     wires a site to the router and the features
test/        node:test suites + fixtures/<site>/ (logged-in fixtures stay local, see .gitignore)
docs/        adding-a-site.md
```

Adding a site: see [docs/adding-a-site.md](docs/adding-a-site.md).

## License
GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later). See [LICENSE](LICENSE).

Language flags from [flag-icons](https://github.com/lipis/flag-icons) (MIT License, Copyright (c) 2013 Panayiotis Lipiridis).
