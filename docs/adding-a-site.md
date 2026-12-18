# Adding a site

A site is one adapter file in `src/sites/` plus its entry in `src/sites/index.js`. The view and the features never change for a new site.

## 1. Look at the site first
Open it in the debug browser and answer:
- Is there an **API** (JSON)? Check the page source for notices, `/api`, `/api/docs`, `openapi.json`. An API is faster and doesn't break when the HTML changes.
- Does the **list page already include tags** (in the cards, in embedded JSON)? Then no per-gallery requests are needed.
- How do **pages** work (`?page=n`, `/page/n`)?
- Is it an **SPA** (content changes without reloads)? HQoL watches URL changes, but the adapter should build data from the URL (or an API), not from a DOM that may still be the old page.
- **Rate limits** (`x-ratelimit-*`, `Retry-After`) and **bot checks** (Cloudflare, Anubis).

Save sample pages to `test/fixtures/<site>/` (pages fetched while logged in stay local).

## 2. Write the adapter
Copy the shape below. `ctx` is the app: `ctx.queue`, `ctx.cache` (small values, localStorage), `ctx.galleries` (gallery info, IndexedDB: the area controller fills items from it, adapters don't need to), `core/tagdb.js` (an id -> tag dictionary in IndexedDB, for sites whose lists give tag ids only, as nhentai does), `ctx.location`, `ctx.liveDocument` (the already-loaded page on first mount, else null), `ctx.favIds`.

```js
import { request } from "../core/request.js";
import { makeTag, normLang } from "../core/model.js";

export default {
  id: "example",                       // used in storage keys
  name: "Example",
  meta: { matches: ["https://example.com/*"], connect: ["example.com"] }, // userscript header
  match: (loc) => loc.host === "example.com",
  queue: { concurrency: 2, delay: 300 },  // stay under the site's limits
  capabilities: { favorites: false, language: true, pageCount: true, pagination: true },
  highlightTags: [{ name: "netorare", code: "N" }],
  hiddenTags: [{ name: "yaoi", code: "" }], // optional: hide tags (blurred cards); default yaoi

  isChallenge: (text) => /Just a moment/.test(text),  // bot-check page -> clear error, not bad data

  // Which page is this? Areas are the lists HQoL replaces.
  route(loc) {
    return {
      type: "list",                       // list | gallery | reader | other
      areas: [{
        key: "main", kind: "grid",        // grid | row
        container: ".gallery-list",       // selector or (document) => Element
        hide: [".pagination"],            // more site elements to hide
        widen: true,                      // optional: lift fixed max-widths on the site wrappers around our view, so the grid uses the page width
        paginate: true,
        page: 1,                          // current page number
      }],
    };
  },

  // One page of an area -> { items, page: { current, last } }
  async loadArea(ctx, route, area, n) { /* ... */ },

  // Items missing tags get fetchInfo() through the queue (visible ones first).
  needsInfo: (item) => item.tags == null,
  async fetchInfo(ctx, item, priority) { /* -> { tags, pages?, language?, fav? } */ },

  parseGalleryPage: (doc) => ({ tags: [] }),   // optional: cache info when the user opens a gallery
  pageHref: (loc, n) => `/?page=${n}`,         // for ← / → shortcuts
  favorites: { /* optional: available(), loadAll(ctx, {state,onPage}), check(ctx,id), watch(url,method) */ },
  onPage(ctx, route) { /* optional site extras; return a cleanup function */ },

  // Optional: the HQoL reader on reader routes ({ type: "reader", galleryId, page }).
  reader: {
    ready: (doc) => true,                     // false = not the reader yet (a bot check at the same URL)
    stallMs: 0,                               // > 0: a page URL still loading after this tries its next alt
    async load(ctx, route) {                  // -> { title, gallery, dir: "ltr"|"rtl"|null,
      /* ... */                               //      pages: [{ href, src, alts, w, h, thumb }] }
    },
  },
  // favorites.set(ctx, id, on) -> new state: lets the reader's ♥ add and remove favorites.
};
```

Item shape (see `src/core/model.js`): `{ id, url, title, thumb, srcset?, w?, h?, pages, language, tags: Tag[] | null, fav, status }`, Tag = `{ ns, name }` made with `makeTag(ns, name)`. Language codes come from `normLang()`.

Rules:
- **Don't touch the DOM at import time** — `build.mjs` imports adapters in Node to build the header.
- Build every element through the view; the adapter only returns data.
- Use `ctx.queue.add(fn, { priority, key, bucket, retries })` for every request. Give endpoints with their own rate limit their own `bucket`.

## 3. Register, test, install
1. Add it to `src/sites/index.js`.
2. Add parser tests to `test/parsers.test.mjs` against your fixtures; `npm test`.
3. `npm run build`, then reinstall the dev stub (the header gained a `@match`).
4. Check every page type in the browser: list, search, tag page, favorites, gallery, page 2, load more, reload (the view state comes back), a `#hqol=` link.
