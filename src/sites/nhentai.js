// nhentai.net adapter: uses the official JSON API v2 (works from the site's
// origin without a key; favorites need the user's access_token cookie).
// Adapters must not touch the DOM at import time: build.mjs imports them in Node
// to read `meta` for the userscript header.

import { request } from "../core/request.js";
import { TagDB } from "../core/tagdb.js";
import { makeTag, normLang } from "../core/model.js";
import { cookie, withParam } from "./common.js";
import { ensureReaderDefaults, watchReaderSettings } from "./nhentai-reader.js";
import { defaultHighlights } from "../core/highlight.js";

const API = "/api/v2";
const READY_TIMEOUT_MS = 5000;

/** Resolve once `test()` is truthy (checked on DOM changes), or after `ms`. */
function waitFor(test, ms) {
  if (test()) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      obs.disconnect();
      clearTimeout(timer);
      resolve();
    };
    const obs = new MutationObserver(() => test() && done());
    obs.observe(document.documentElement, { childList: true, subtree: true });
    const timer = setTimeout(done, ms);
  });
}
const TAG_ROUTES = ["tag", "artist", "character", "parody", "group", "language", "category"];
const THUMB_SERVERS = ["https://t1.nhentai.net", "https://t2.nhentai.net", "https://t3.nhentai.net", "https://t4.nhentai.net"];
const IMAGE_SERVERS = ["https://i1.nhentai.net", "https://i2.nhentai.net", "https://i3.nhentai.net", "https://i4.nhentai.net"];
const LANG_SKIP = new Set(["translated", "rewrite"]);
const TAG_CHUNK = 100;
const FAV_PAGE_LIMIT = 200;

const SEL = {
  // Home / tag pages: .index-container. Search (and other newer pages): a plain
  // .container holding a results header + sort, then .gallery-grid: replace only the grid.
  main: ".container.index-container:not(.index-popular), #content > .container:not(.index-container) > .gallery-grid",
  popular: ".container.index-container.index-popular",
  related: "#related-container",
  favorites: "#favcontainer",
  pagination: "section.pagination",
};

function authHeaders() {
  const token = cookie("access_token");
  return token ? { Authorization: `User ${token}` } : {};
}

function api(path, opts = {}) {
  return request(path.startsWith("/") ? path : `${API}/${path}`, {
    type: "json",
    ...opts,
    headers: { Accept: "application/json", ...authHeaders(), ...opts.headers },
  });
}

/** Tag dictionary id -> [type, name], in IndexedDB (see core/tagdb.js). */
function tagDB(ctx) {
  return (ctx.tagDB ||= new TagDB("nhentai", { cache: ctx.cache }));
}

/** Make sure every id in `ids` is in the dictionary. */
export async function resolveTagIds(ctx, ids) {
  const db = tagDB(ctx);
  const dict = await db.load();
  const missing = [...new Set(ids.map(String))].filter((id) => !(id in dict));
  for (let i = 0; i < missing.length; i += TAG_CHUNK) {
    const chunk = missing.slice(i, i + TAG_CHUNK);
    const list = await ctx.queue.add(() => api(`${API}/tags/ids?ids=${chunk.join(",")}`), { priority: 50 });
    const got = new Map((list || []).map((t) => [String(t.id), [t.type, t.name]]));
    // Unknown ids: remember them so they're not asked for again (for a while, see tagdb.js).
    await db.put(chunk.map((id) => [id, got.get(id) || ["tag", `#${id}`]]));
  }
  return dict;
}

function tagsFrom(entries) {
  const tags = [];
  let language = null;
  for (const [type, name] of entries) {
    if (type === "language") {
      if (!LANG_SKIP.has(name) && !language) language = normLang(name);
      continue;
    }
    tags.push(makeTag(type, name));
  }
  return { tags, language };
}

/** API list entry -> Item. `dict` maps tag id -> [type, name]. */
export function itemFromEntry(e, dict) {
  const { tags, language } = tagsFrom((e.tag_ids || []).map((id) => dict[id]).filter(Boolean));
  const thumbPath = e.thumbnail || `galleries/${e.media_id}/thumb.jpg`;
  return {
    id: String(e.id),
    url: `/g/${e.id}/`,
    title: e.english_title || e.japanese_title || `#${e.id}`,
    altTitle: e.japanese_title || null,
    ...thumbUrls(e.id, thumbPath),
    w: e.thumbnail_width || null,
    h: e.thumbnail_height || null,
    pages: e.num_pages ?? null,
    favorites: e.num_favorites ?? null,
    language: language || guessLangFromTitle(e.english_title || ""),
    tags,
    fav: null,
    blacklisted: !!e.blacklisted,
    status: "ok",
  };
}

/** Full gallery (GET /galleries/{id}) -> Item. */
export function itemFromGallery(g) {
  const { tags, language } = tagsFrom((g.tags || []).map((t) => [t.type, t.name]));
  return {
    id: String(g.id),
    url: `/g/${g.id}/`,
    title: g.title?.english || g.title?.pretty || g.title?.japanese || `#${g.id}`,
    altTitle: g.title?.japanese || null,
    ...(g.thumbnail?.path ? thumbUrls(g.id, g.thumbnail.path) : { thumb: null }),
    w: g.thumbnail?.width || null,
    h: g.thumbnail?.height || null,
    pages: g.num_pages ?? null,
    favorites: g.num_favorites ?? null,
    language,
    tags,
    fav: null,
    status: "ok",
  };
}

/** Same server for a gallery as the site picks (id mod 4), the others as fallbacks. */
function serverUrls(servers, id, path) {
  const n = servers.length;
  const first = Number(id) % n;
  return servers.map((_, i) => `${servers[(first + i) % n]}/${path}`);
}

/** Full gallery (GET /galleries/{id}) -> reader data. */
export function readerFromGallery(g) {
  const id = String(g.id);
  return {
    title: g.title?.english || g.title?.pretty || g.title?.japanese || `#${id}`,
    gallery: `/g/${id}/`,
    dir: null,
    pages: (g.pages || []).map((p, i) => {
      const [src, ...alts] = serverUrls(IMAGE_SERVERS, id, p.path);
      return {
        href: `/g/${id}/${p.number || i + 1}/`,
        src,
        alts,
        w: p.width || null,
        h: p.height || null,
        thumb: p.thumbnail ? serverUrls(THUMB_SERVERS, id, p.thumbnail)[0] : null,
      };
    }),
  };
}

function thumbUrls(id, path) {
  const n = THUMB_SERVERS.length;
  const first = Number(id) % n;
  const all = THUMB_SERVERS.map((_, i) => `${THUMB_SERVERS[(first + i) % n]}/${path}`);
  return { thumb: all[0], thumbAlts: all.slice(1) };
}

function guessLangFromTitle(title) {
  if (/\[english\]/i.test(title)) return "en";
  if (/\[chinese\]|中国翻訳/i.test(title)) return "zh";
  return null;
}

/** Map a site URL to the API URL of its main list, for page n. */
/** Same API call? Path and query, in any parameter order. */
function sameApiUrl(a, b) {
  const ua = new URL(a, "https://x"), ub = new URL(b, "https://x");
  const q = (u) => [...u.searchParams].map(([k, v]) => `${k}=${v}`).sort().join("&");
  return ua.pathname === ub.pathname && q(ua) === q(ub);
}

/**
 * An API response the server embedded in the loaded page (SvelteKit's
 * script[data-sveltekit-fetched]), if it was a 200. Saves a request on the
 * first load; the server's own call can be rate-limited too, so check status.
 */
export function embeddedApi(doc, url) {
  if (!doc) return null;
  for (const s of doc.querySelectorAll("script[data-sveltekit-fetched][data-url]")) {
    if (!sameApiUrl(s.getAttribute("data-url"), url)) continue;
    try {
      const o = JSON.parse(s.textContent);
      if (o.status !== 200) return null;
      return typeof o.body === "string" ? JSON.parse(o.body) : o.body;
    } catch {
      return null;
    }
  }
  return null;
}

export function listApiFor(loc, n, ctx) {
  const sp = new URLSearchParams(loc.search);
  const path = loc.pathname.replace(/\/+$/, "") || "/";
  const sort = sp.get("sort") || "date";
  if (path === "/") return `${API}/galleries?page=${n}`;
  if (path === "/search") {
    return `${API}/search?query=${encodeURIComponent(sp.get("q") || "")}&sort=${encodeURIComponent(sort)}&page=${n}`;
  }
  if (path === "/user/favorites" || path === "/favorites") {
    const q = sp.get("q");
    return `${API}/favorites?page=${n}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  }
  const m = path.match(/^\/([a-z]+)\/([^/]+)$/);
  if (m && TAG_ROUTES.includes(m[1]) && ctx?.tagId != null) {
    return `${API}/galleries/tagged?tag_id=${ctx.tagId}&sort=${encodeURIComponent(sort)}&page=${n}`;
  }
  return null;
}

function currentPage(loc) {
  return Math.max(1, parseInt(new URLSearchParams(loc.search).get("page") || "1", 10) || 1);
}

export default {
  id: "nhentai",
  name: "nhentai",
  meta: {
    matches: ["https://nhentai.net/*"],
    connect: ["nhentai.net"],
  },
  match: (loc) => loc.host === "nhentai.net",
  // SvelteKit hydrates the server's HTML on load and walks its DOM to do it: an
  // <hqol-root> in there before that makes hydration fail, and the site then
  // redraws the page from scratch, dropping our areas. Its root component adds
  // #svelte-announcer once mounted, so mount after that (or after a timeout).
  ready: () => waitFor(() => document.getElementById("svelte-announcer"), READY_TIMEOUT_MS),
  queue: { concurrency: 2, delay: 250 },
  capabilities: { favorites: true, language: true, pageCount: true, pagination: true },
  warningTags: defaultHighlights(),

  isChallenge(text) {
    return text.length < 20000 && /<title>Just a moment|cf-chl-|challenge-platform/i.test(text);
  },

  route(loc) {
    const path = loc.pathname.replace(/\/+$/, "") || "/";
    const page = currentPage(loc);
    let m;
    if ((m = path.match(/^\/g\/(\d+)\/(\d+)$/))) return { type: "reader", galleryId: m[1], page: parseInt(m[2], 10), areas: [] };
    if ((m = path.match(/^\/g\/(\d+)$/))) {
      return {
        type: "gallery",
        galleryId: m[1],
        areas: [{ key: "related", kind: "row", title: "More like this", container: SEL.related, paginate: false }],
      };
    }
    const main = (extra = {}) => ({
      key: "main",
      kind: "grid",
      container: SEL.main,
      hide: [SEL.pagination],
      paginate: true,
      // Search keeps the site's results header, so our grid sits in its
      // 1200px .container: lift that cap so the grid is as wide as on home.
      widen: true,
      page,
      ...extra,
    });
    if (path === "/") {
      const areas = [];
      if (page === 1) areas.push({ key: "popular", kind: "row", title: "Popular now", container: SEL.popular, paginate: false });
      areas.push(main());
      return { type: "list", areas };
    }
    if (path === "/search") return { type: "list", areas: [main()] };
    if (path === "/user/favorites" || path === "/favorites") {
      return { type: "list", favoritesPage: true, areas: [main({ container: `${SEL.favorites}, ${SEL.main}` })] };
    }
    m = path.match(/^\/([a-z]+)\/([^/]+)$/);
    if (m && TAG_ROUTES.includes(m[1])) return { type: "list", tagRoute: { type: m[1], slug: m[2] }, areas: [main()] };
    return { type: "other", areas: [] };
  },

  /** Load one page of an area. Returns { items, page: { current, last } }. */
  async loadArea(ctx, route, area, n) {
    const loc = ctx.location;
    let data;
    if (area.key === "popular") {
      const url = `${API}/galleries/popular`;
      data = embeddedApi(ctx.liveDocument, url) || (await ctx.queue.add(() => api(url), { priority: 90 }));
      data = { result: data.result || data, num_pages: 1 };
    } else if (area.key === "related") {
      data = await ctx.queue.add(() => api(`${API}/galleries/${route.galleryId}/related`), { priority: 80 });
      data = { result: data.result || data, num_pages: 1 };
    } else {
      if (route.tagRoute && ctx.tagId == null) {
        const tagUrl = `${API}/tags/${route.tagRoute.type}/${encodeURIComponent(route.tagRoute.slug)}`;
        const t = embeddedApi(ctx.liveDocument, tagUrl) || (await ctx.queue.add(() => api(tagUrl), { priority: 95 }));
        ctx.tagId = t.id;
      }
      const url = listApiFor(loc, n, ctx);
      if (!url) throw new Error("no API for this page");
      const bucket = route.favoritesPage ? "favorites" : "default";
      data = embeddedApi(ctx.liveDocument, url) || (await ctx.queue.add(() => api(url), { priority: 90, key: url, bucket }));
    }
    const entries = data.result || [];
    const dict = await resolveTagIds(ctx, entries.flatMap((e) => e.tag_ids || []));
    const items = entries.map((e) => itemFromEntry(e, dict));
    if (route.favoritesPage) items.forEach((it) => (it.fav = true));
    return { items, page: { current: n, last: data.num_pages || n } };
  },

  needsInfo: () => false,

  /** Site extras per page. Returns a cleanup function. */
  onPage(ctx, route) {
    ensureReaderDefaults();
    if (route.type === "reader") return watchReaderSettings();
    return null;
  },

  reader: {
    // Four image servers: one that's slow for a page gets swapped for the next.
    stallMs: 10000,
    async load(ctx, route) {
      const url = `${API}/galleries/${route.galleryId}`;
      const g = embeddedApi(ctx.liveDocument, url) || (await ctx.queue.add(() => api(url), { priority: 95, key: `g:${route.galleryId}` }));
      return readerFromGallery(g);
    },
  },

  async fetchInfo(ctx, item) {
    const g = await ctx.queue.add(() => api(`${API}/galleries/${item.id}`), { priority: 60, key: `g:${item.id}` });
    return itemFromGallery(g);
  },

  pageHref(loc, n) {
    return withParam(loc, "page", n);
  },

  favorites: {
    available: () => !!cookie("access_token"),
    /**
     * All favorite ids (paged API, 25 per page, 25 requests/min).
     * Resumes from `state` ({ page, ids }) and reports progress after each
     * page, so a 429 halfway keeps what was fetched.
     */
    async loadAll(ctx, { state, onPage } = {}) {
      const ids = new Set(state?.ids || []);
      for (let p = state?.page || 1; p <= FAV_PAGE_LIMIT; p++) {
        // ~15/min: leaves room under the 25/min limit for the site's own favorites page.
        if (p > 1) await new Promise((r) => setTimeout(r, 4000));
        const data = await ctx.queue.add(() => api(`${API}/favorites?page=${p}`), { priority: 5, bucket: "favorites", retries: 0, keep: true });
        for (const e of data.result || []) ids.add(String(e.id));
        const done = p >= (data.num_pages || 1);
        onPage?.({ ids, page: p + 1, done });
        if (done) break;
      }
      return ids;
    },
    async check(ctx, id) {
      const r = await ctx.queue.add(() => api(`${API}/galleries/${id}/favorite`), { priority: 70, bucket: "favorites", retries: 0 });
      return !!r.favorited;
    },
    /** Add (on) or remove a favorite. Returns the new state. */
    async set(ctx, id, on) {
      await ctx.queue.add(() => api(`${API}/galleries/${id}/favorite`, { method: on ? "POST" : "DELETE", type: "text" }), {
        priority: 99,
        bucket: "favorites",
        retries: 0,
      });
      return on;
    },
    /** Site request -> { id, fav? } when it changes a favorite. */
    watch(url, method) {
      const m = url.match(/\/api\/v2\/galleries\/(\d+)\/favorite(?:\?|$)/);
      if (!m || method === "GET") return null;
      return { id: m[1], fav: method === "POST" ? true : method === "DELETE" ? false : undefined };
    },
  },
};
