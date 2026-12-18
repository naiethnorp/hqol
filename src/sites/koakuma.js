// koakuma.moe adapter: HTML lists (cards), tags from each gallery page
// (the JSON:API returns no tags), favorites from the JSON:API.
// Protected by Anubis: a request can get the challenge page instead of data.
// Adapters must not touch the DOM at import time: build.mjs imports them in Node
// to read `meta` for the userscript header.

import { request } from "../core/request.js";
import { makeTag, normLang } from "../core/model.js";
import { intFrom, absUrl, withParam, maxPageFromLinks } from "./common.js";
import { solveInIframe } from "../core/challenge.js";
import { defaultHighlights } from "../core/highlight.js";

const LANG_SKIP = new Set(["translated", "rewrite"]);
const CARD = "article[data-gallery-card]";

function jsonApi(url, opts = {}) {
  return request(url, { type: "json", ...opts, headers: { Accept: "application/vnd.api+json", ...opts.headers } });
}

/**
 * Home page rows: each carousel (Popular, Latest: Koharu, ...) and the
 * "Latest uploads" row, as { key, title, scope(doc) -> Element }.
 */
export function homeAreas(doc) {
  const out = [];
  doc.querySelectorAll("k-carousel[aria-labelledby]").forEach((c) => {
    const id = c.getAttribute("aria-labelledby");
    const title = doc.getElementById(id)?.textContent.trim() || id;
    out.push({ key: id.replace(/-title$/, ""), title, scope: (d) => d.querySelector(`k-carousel[aria-labelledby="${id}"]`) });
  });
  if (doc.querySelector("#latest-row")) out.push({ key: "latest-row", title: "Latest uploads", scope: (d) => d.querySelector("#latest-row") });
  return out;
}

/**
 * The element holding the cards (their closest shared parent).
 * `opts.scope(doc)` limits the search to one element.
 */
export function findGrid(doc, opts = {}) {
  const root = opts.scope ? opts.scope(doc) : doc;
  if (!root) return null;
  const cards = [...root.querySelectorAll(CARD)];
  if (!cards.length) return null;
  let el = cards[0].parentElement;
  while (el && !cards.every((c) => el.contains(c))) el = el.parentElement;
  return el;
}

export function parseList(doc, base, opts = {}) {
  const grid = findGrid(doc, opts);
  const items = [];
  const seen = new Set();
  for (const card of grid ? grid.querySelectorAll(CARD) : []) {
    const a = card.querySelector('a[href^="/g/"]');
    const id = a?.getAttribute("href").match(/^\/g\/(\d+)/)?.[1];
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const img = card.querySelector("img");
    const title = card.querySelector("h2 a, h3 a")?.textContent.trim() || a.getAttribute("title") || "";
    const flag = card.querySelector("svg[data-flag]")?.getAttribute("aria-label");
    const pagesText = [...card.querySelectorAll("span")].map((s) => s.textContent).find((t) => /^\s*\d+\s+pages?\s*$/i.test(t));
    items.push({
      id,
      url: `/g/${id}`,
      title,
      thumb: img ? absUrl(img.getAttribute("src"), base) : null,
      srcset: img?.getAttribute("srcset") || null,
      w: intFrom(img?.getAttribute("width")),
      h: intFrom(img?.getAttribute("height")),
      pages: intFrom(pagesText),
      language: flag ? normLang(flag) : null,
      category: card.querySelector('a[href^="/categories/"]')?.textContent.trim() || null,
      tags: null,
      fav: null,
      status: "idle",
    });
  }
  const sp = new URLSearchParams(base ? new URL(base).search : "");
  const current = parseInt(sp.get("page") || "1", 10) || 1;
  const last = maxPageFromLinks(doc, 'a[href*="page="]', /[?&]page=(\d+)/) || current;
  return { items, current, last: Math.max(last, current) };
}

/** Gallery page -> partial Item. Tags are links with title "namespace:name". */
export function parseGallery(doc) {
  const tags = [];
  let language = null;
  const seen = new Set();
  for (const a of doc.querySelectorAll('[data-tag] a[href^="/tags/"][title]')) {
    const title = a.getAttribute("title");
    const i = title.indexOf(":");
    const ns = i > 0 ? title.slice(0, i) : "tag";
    const name = i > 0 ? title.slice(i + 1) : title;
    const key = `${ns}:${name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (ns === "language") {
      if (!LANG_SKIP.has(name.toLowerCase()) && !language) language = normLang(name);
      continue;
    }
    tags.push(makeTag(ns, name));
  }
  // Tags without a namespace prefix in the title: read the section's dt.
  if (!tags.length) {
    for (const dd of doc.querySelectorAll("dt[data-namespace] + dd")) {
      const ns = dd.previousElementSibling.getAttribute("data-namespace");
      for (const a of dd.querySelectorAll('a[href^="/tags/"]')) {
        const name = a.querySelector("span")?.textContent.trim() || a.textContent.trim();
        if (ns === "language") {
          if (!LANG_SKIP.has(name.toLowerCase()) && !language) language = normLang(name);
        } else tags.push(makeTag(ns, name));
      }
    }
  }
  const out = { tags, status: "ok" };
  if (language) out.language = language;
  return out;
}

/** Reader page -> reader data; null on the "Quick check" page that comes before it. */
export function parseReader(doc, id) {
  const links = [...doc.querySelectorAll("a[data-reader-preview][data-src]")];
  if (!links.length) return null;
  const pages = links
    .map((a) => ({
      n: intFrom(a.getAttribute("data-reader-preview")),
      href: a.getAttribute("href") || `/g/${id}/read/${a.getAttribute("data-reader-preview")}`,
      src: a.getAttribute("data-src"),
      alts: [],
      w: intFrom(a.getAttribute("data-width")),
      h: intFrom(a.getAttribute("data-height")),
      thumb: null,
    }))
    .sort((x, y) => x.n - y.n);
  const dir = doc.querySelector("k-reader")?.getAttribute("data-direction");
  const title = (doc.querySelector("title")?.textContent || "").replace(/\s*-\s*Koakuma\s*$/, "").trim();
  return { title, gallery: `/g/${id}`, dir: dir === "rtl" || dir === "ltr" ? dir : null, pages };
}

function csrfToken() {
  return document.querySelector('meta[name="csrf-token"]')?.getAttribute("content") || "";
}

export default {
  id: "koakuma",
  name: "Koakuma",
  meta: {
    matches: ["https://koakuma.moe/*"],
    connect: ["koakuma.moe"],
  },
  match: (loc) => loc.host === "koakuma.moe",
  // 120 reads/min per IP for visitors -> stay under it.
  queue: { concurrency: 1, delay: 650 },
  capabilities: { favorites: true, language: true, pageCount: true, pagination: true },
  highlightTags: defaultHighlights(),

  isChallenge(text) {
    return text.length < 40000 && /Making sure you(?:&#39;|')re not a bot|anubis_challenge|id="anubis/i.test(text);
  },

  /** Anubis: let the browser solve it in a hidden iframe, then retry. */
  solveChallenge: (url) => solveInIframe(url),

  route(loc) {
    const path = loc.pathname.replace(/\/+$/, "") || "/";
    let m;
    if ((m = path.match(/^\/g\/(\d+)$/))) return { type: "gallery", galleryId: m[1], areas: [] };
    if ((m = path.match(/^\/g\/(\d+)\/read\/(\d+)$/))) return { type: "reader", galleryId: m[1], page: parseInt(m[2], 10), areas: [] };
    const page = parseInt(new URLSearchParams(loc.search).get("page") || "1", 10) || 1;
    const list = (extra = {}) => ({
      type: "list",
      ...extra,
      // widen: the page sits in a 1440px main column; let our grid use the page width.
      areas: [{ key: "main", kind: "grid", container: findGrid, hide: ['nav[aria-label^="Pages"]'], paginate: true, widen: true, page }],
    });
    if (path === "/browse" || path === "/popular") return list();
    if (path === "/library") return list({ favoritesPage: true });
    if (/^\/(tags|categories|collections)\/[^/]+$/.test(path)) return list();
    if (path === "/") {
      // Rows come from the page itself (its carousels), so this needs the DOM.
      const doc = typeof document !== "undefined" ? document : null;
      return {
        type: "list",
        areas: (doc ? homeAreas(doc) : []).map((a) => ({
          key: a.key,
          kind: "row",
          title: a.title,
          // Hide the whole carousel (its own heading + arrows) and put our row there.
          container: (d) => a.scope(d),
          sectionOpts: { scope: a.scope },
          paginate: false,
          widen: true,
          page: 1,
        })),
      };
    }
    return { type: "other", areas: [] };
  },

  async loadArea(ctx, route, area, n) {
    const href = withParam(ctx.location, "page", n === 1 && !new URLSearchParams(ctx.location.search).has("page") ? null : n);
    const doc =
      n === area.page && ctx.liveDocument ? ctx.liveDocument : await ctx.queue.add(() => request(href, { type: "doc" }), { priority: 90 });
    const { items, last } = parseList(doc, absUrl(href), area.sectionOpts);
    for (const it of items) {
      if (route.favoritesPage) it.fav = true;
    }
    return { items, page: { current: n, last } };
  },

  needsInfo: (item) => item.tags == null,

  async fetchInfo(ctx, item, priority = 20) {
    const doc = await ctx.queue.add(() => request(item.url, { type: "doc" }), { priority, key: `g:${item.id}` });
    return parseGallery(doc);
  },

  parseGalleryPage: (doc) => parseGallery(doc),

  pageHref(loc, n) {
    return withParam(loc, "page", n);
  },

  reader: {
    // A daily Cloudflare "Quick check" page comes first at the same URL: leave it
    // alone. Passing it loads the real reader, a new page.
    ready: (doc) => !!doc.querySelector("a[data-reader-preview]"),
    async load(ctx, route) {
      const doc = ctx.liveDocument || (await ctx.queue.add(() => request(`/g/${route.galleryId}/read/1`, { type: "doc" }), { priority: 95 }));
      const r = parseReader(doc, route.galleryId);
      if (!r) throw new Error("the reader isn't open yet (Quick check)");
      return r;
    },
  },

  favorites: {
    available: () => true,
    async loadAll(ctx) {
      const ids = new Set();
      let url = "/api/v1/me/favorites?page[size]=48&page[number]=1&include=";
      for (let i = 0; url && i < 100; i++) {
        let data;
        try {
          data = await ctx.queue.add(() => jsonApi(url), { priority: 5, bucket: "favorites", retries: 0, keep: true });
        } catch (e) {
          if (e.status === 401 || e.status === 403) return null; // not logged in
          throw e;
        }
        for (const f of data.data || []) ids.add(String(f.relationships?.gallery?.data?.id || f.id));
        url = data.links?.next || null;
      }
      return ids;
    },
    async check(ctx, id) {
      try {
        await ctx.queue.add(() => jsonApi(`/api/v1/me/favorites/${id}`), { priority: 70 });
        return true;
      } catch (e) {
        if (e.status === 404) return false;
        throw e;
      }
    },
    async set(ctx, id, on) {
      const headers = { "X-CSRF-Token": csrfToken(), "Content-Type": "application/vnd.api+json" };
      const opts = on
        ? {
            method: "POST",
            headers,
            body: JSON.stringify({ data: { type: "favorites", relationships: { gallery: { data: { type: "galleries", id: String(id) } } } } }),
          }
        : { method: "DELETE", headers };
      await ctx.queue.add(() => jsonApi(on ? "/api/v1/me/favorites" : `/api/v1/me/favorites/${id}`, { ...opts, type: "text" }), {
        priority: 99,
        bucket: "favorites",
        retries: 0,
      });
      return on;
    },
    watch(url, method) {
      if (method === "GET") return null;
      const m = url.match(/\/me\/favorites\/(\d+)/) || url.match(/\/g\/(\d+)\/favou?rite/);
      if (m) return { id: m[1], fav: method === "DELETE" ? false : undefined };
      return /\/me\/favorites(?:\?|$)/.test(url) ? { id: null } : null;
    },
  },
};
