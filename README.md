<p align="center"><img src="docs/logo.svg" width="128" alt="HQoL logo"></p>

# HQoL

Your QoL H Tools.

A userscript (Tampermonkey) that replaces the gallery lists of supported sites with one gallery view that looks the same everywhere. It shows each gallery's tags, page count, language and favorite status, and lets you highlight, show only, or hide galleries by tag.

## Features
- Gallery cards with page count, language, ♥ for your favorites, and warning-tag chips (e.g. `N`, `C`)
- Hover tooltip with every tag, grouped by namespace, plus a larger preview; on phones and other touch screens, an ⓘ button on each card opens the same as a bottom sheet
- Tag panel: highlight tags, picked tags (× to remove) added through a search with suggestions from the loaded galleries, language filter
- Three modes: **Highlight**, **Only** (just ticked tags), **Hide** (no ticked tags)
- Load more pages into the same view, optional infinite scroll (Settings)
- Page state (mode, ticked tags, pages loaded) is kept per tab in sessionStorage: reload or back restores it, the URL stays clean. Menu → "copy link with current view" gives a `#hqol=…` link for bookmarks; opening it restores the view and removes the anchor
- Keyboard shortcuts (`h` `o` `x` mode, `t` tags, `l` load, `←` `→` pages, `v` switch view, `s` settings)
- Settings: card size (Auto: small on narrow screens), theme, hover preview, highlight tags per site (text, emoji or a small image, a color, on/off; export / import), gallery cache retention (IndexedDB), request delay, export / import
- One-row toolbar on every screen: on narrower ones the stats get short and pages per load, settings and the site's view move into the ⋯ menu; on phones the labels become icons
- Switch back to the site's own view at any time (`v` or the ⇄ button); HQoL falls back to it if a site changes and the adapter breaks
- Reader: the same full-window reader on every site's reader page. Single page (click or tap the sides to turn) or a scrolling strip; fit width / height / original; left to right or right to left (the site's choice by default); page grid (`g`); ♥ adds or removes the favorite; a small status shows how many of the next pages are loaded (20 by default). It remembers the last page read per gallery (on by default, Settings → Reader): opening a gallery at page 1 offers "Continue at page 12", and cards show "12/42" (✓ when finished). The address bar follows the page, and Back leaves the reader in one step. Keys: `←` `→` `Space` `Home` `End`, `m` mode, `f` fit, `b`/`Esc` back to the gallery
- nhentai's own reader (with the HQoL view off): default reader settings and a 30-page preload option

## Development
```bash
npm install
npm run dev     # rebuild dist/ on every change
npm test        # parser + queue tests (Node test runner)
npm run build   # one-off build
npm run release # build and copy the userscript to release/
```

Dev loader: install `dist/hqol.dev.user.js` in Tampermonkey (open `file:///…/dist/hqol.dev.user.js`). It `@require`s `dist/hqol.user.js` from disk, so a page reload picks up every rebuild. Tampermonkey needs **Allow access to file URLs** (chrome://extensions → Tampermonkey → Details). Reinstall the stub only when the header changes (a new site, new grants).

Debug logging: settings → Debug logging, or `localStorage["hqol:debug"] = "1"` on the site. Only the setting also puts `window.hqol` (the app) on the page.

## Layout
```
src/
  core/      request queue, storage, settings, hooks, store, DOM helpers
  sites/     one adapter per site (+ common helpers)
  view/      shadow-DOM view: root, card, tooltip, area (toolbar/panel/grid), settings, styles
  features/  area controller, favorites, gallery page, shortcuts
  app.js     wires a site to the router and the features
test/        node:test suites + fixtures/<site>/ (logged-in fixtures stay local, see .gitignore)
docs/        adding-a-site.md
```

Adding a site: see [docs/adding-a-site.md](docs/adding-a-site.md).

## License
GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later). See [LICENSE](LICENSE).
