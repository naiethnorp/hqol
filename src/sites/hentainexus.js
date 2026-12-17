// hentainexus.com adapter: server-rendered HTML; tags need a fetch of each
// gallery page.
// Adapters must not touch the DOM at import time: build.mjs imports them in Node
// to read `meta` for the userscript header.

import { request } from "../core/request.js";
import { makeTag } from "../core/model.js";
import { intFrom, absUrl, maxPageFromLinks } from "./common.js";
import { defaultHighlights } from "../core/highlight.js";

const SEL = {
  grid: ".columns.is-multiline",
  card: '.column > a[href^="/view/"]',
  pagination: "nav.pagination",
};

const NS_ROWS = { artist: "artist", magazine: "magazine", parody: "parody", publisher: "publisher", circle: "group", event: "event" };

/** List page (live document or fetched) -> { items, current, last }. */
export function parseList(doc, base) {
  const items = [];
  for (const a of doc.querySelectorAll(`${SEL.grid} ${SEL.card}`)) {
    const href = a.getAttribute("href");
    const id = href.match(/\/view\/(\d+)/)?.[1];
    if (!id) continue;
    const img = a.querySelector(".card-image img");
    items.push({
      id,
      url: `/view/${id}`,
      title: (a.querySelector(".card-header-title")?.textContent || a.querySelector("header")?.getAttribute("title") || "").trim(),
      thumb: img ? absUrl(img.getAttribute("src"), base) : null,
      w: null,
      h: null,
      pages: null,
      language: "en",
      tags: null,
      fav: null,
      status: "idle",
    });
  }
  const cur = doc.querySelector('nav.pagination [aria-current="page"]');
  const current = intFrom(cur?.textContent) || 1;
  const last = maxPageFromLinks(doc, "nav.pagination a.pagination-link", /\/page\/(\d+)/) || current;
  return { items, current, last };
}

/** Gallery page -> partial Item. */
export function parseGallery(doc) {
  const out = { tags: [], pages: null, language: "en", status: "ok" };
  for (const row of doc.querySelectorAll("tr")) {
    const label = row.querySelector("td.viewcolumn")?.textContent.trim().toLowerCase();
    const cell = row.querySelector("td.viewcolumn + td");
    if (!label || !cell) continue;
    if (label === "pages") out.pages = intFrom(cell.textContent);
    else if (label === "tags") {
      for (const a of cell.querySelectorAll('a[href*="q=tag:"]')) {
        const clone = a.cloneNode(true);
        clone.querySelectorAll(".small-tag-count, .tag-count").forEach((s) => s.remove());
        const name = clone.textContent.replace(/\(\s*[\d,]+\s*\)\s*$/, "").trim();
        if (name) out.tags.push(makeTag("tag", name));
      }
    } else if (NS_ROWS[label]) {
      const links = [...cell.querySelectorAll("a")];
      for (const a of links.length ? links : [cell]) {
        const name = a.textContent.replace(/\(\s*[\d,]+\s*\)\s*$/, "").trim();
        if (name) out.tags.push(makeTag(NS_ROWS[label], name));
      }
    }
  }
  const title = doc.querySelector("h1.title")?.textContent.trim();
  if (title) out.title = title;
  // Logged in only; an unstarred button may have no data-starred at all.
  const star = doc.querySelector(".star-button[data-gallery]");
  if (star) out.fav = star.getAttribute("data-starred") === "true";
  return out;
}

/**
 * The reader's page list: the site's reader.min.js decodes the first argument
 * of initReader() (XOR with the hostname, then an RC4-like stream keyed by its
 * first 64 bytes) into its `pageData` global. Same steps here.
 */
export function decodeReaderData(b64, hostname) {
  const raw = atob(b64);
  const n = Math.min(hostname.length, 64);
  let s = "";
  for (let i = 0; i < raw.length; i++) s += i < n ? String.fromCharCode(raw.charCodeAt(i) ^ hostname.charCodeAt(i)) : raw[i];
  const primes = [];
  const sieve = [];
  for (let i = 2; primes.length < 16; i++) {
    if (sieve[i]) continue;
    primes.push(i);
    for (let j = i << 1; j <= 256; j += i) sieve[j] = true;
  }
  let c = 0;
  for (let i = 0; i < 64; i++) {
    c ^= s.charCodeAt(i);
    for (let b = 0; b < 8; b++) c = c & 1 ? (c >>> 1) ^ 12 : c >>> 1;
  }
  const step = primes[c & 7];
  const S = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + S[i] + s.charCodeAt(i % 64)) % 256;
    [S[i], S[j]] = [S[j], S[i]];
  }
  const out = [];
  for (let k = 0, i = 0, j = 0, b = 0, a = 0; k + 64 < s.length; k++) {
    i = (i + step) % 256;
    j = (b + S[(j + S[i]) % 256]) % 256;
    b = (b + i + S[i]) % 256;
    [S[i], S[j]] = [S[j], S[i]];
    a = S[(j + S[(i + S[(a + b) % 256]) % 256]) % 256];
    out.push(s.charCodeAt(k + 64) ^ a);
  }
  return JSON.parse(new TextDecoder().decode(new Uint8Array(out)));
}

/** Reader page (live or fetched) -> reader data, or null if it has no initReader call. */
export function parseReader(doc, id, hostname = "hentainexus.com") {
  for (const sc of doc.querySelectorAll("script:not([src])")) {
    const m = sc.textContent.match(/initReader\(\s*"([A-Za-z0-9+/=]+)"\s*,\s*("(?:[^"\\]|\\.)*")\s*,\s*\d+\s*,\s*(\{[^}]*\})/);
    if (!m) continue;
    const data = decodeReaderData(m[1], hostname);
    let title = "";
    let opts = {};
    try {
      title = JSON.parse(m[2]).replace(/\s*::\s*HentaiNexus\s*$/, "");
      opts = JSON.parse(m[3]);
    } catch {
      /* keep defaults */
    }
    const pages = data
      .filter((p) => p.image_source || p.image_avif || p.image_fallback)
      .map((p) => {
        const urls = [p.image_source, p.image_avif, p.image_fallback].filter(Boolean);
        return { href: `/read/${id}/${p.url_label}`, label: p.url_label, src: urls[0], alts: urls.slice(1), w: null, h: null, thumb: null };
      });
    return { title, gallery: `/view/${id}`, dir: opts.direction === "rtl" ? "rtl" : opts.direction === "ltr" ? "ltr" : null, pages };
  }
  return null;
}

/** "/favorites/page/3" -> { prefix: "/favorites", page: 3 }; null if not a paged list. */
function pagedList(path) {
  const m = path.match(/^(\/favorites)?(?:\/page\/(\d+))?$/);
  return m ? { prefix: m[1] || "", page: parseInt(m[2] || "1", 10) } : null;
}

function listUrl(loc, n) {
  const path = loc.pathname.replace(/\/+$/, "") || "/";
  const list = pagedList(path === "/" ? "" : path);
  if (!list) return path + loc.search; // single-page list (explore)
  return (n <= 1 ? list.prefix || "/" : `${list.prefix}/page/${n}`) + loc.search;
}

const loggedIn = () => typeof document !== "undefined" && !!document.querySelector('a[href="/logout"]');

export default {
  id: "hentainexus",
  name: "HentaiNexus",
  meta: {
    matches: ["https://hentainexus.com/*"],
    connect: ["hentainexus.com"],
  },
  match: (loc) => loc.host === "hentainexus.com",
  queue: { concurrency: 2, delay: 400 },
  capabilities: { favorites: true, language: false, pageCount: true, pagination: true },
  warningTags: defaultHighlights([{ name: "forced", code: "" }]),

  isChallenge(text) {
    return text.length < 20000 && /<title>Just a moment|cf-chl-/i.test(text);
  },

  route(loc) {
    const path = loc.pathname.replace(/\/+$/, "") || "/";
    let m;
    if ((m = path.match(/^\/view\/(\d+)$/))) return { type: "gallery", galleryId: m[1], areas: [] };
    if ((m = path.match(/^\/read\/(\d+)(?:\/(\d+))?$/))) return { type: "reader", galleryId: m[1], page: parseInt(m[2] || "1", 10), areas: [] };
    const container = `section.section > .container ${SEL.grid}`;
    const list = pagedList(path === "/" ? "" : path);
    if (list) {
      const fav = list.prefix === "/favorites";
      return {
        type: fav ? "favorites" : "list",
        favoritesPage: fav,
        areas: [{ key: "main", kind: "grid", container, hide: [SEL.pagination], paginate: true, page: list.page }],
      };
    }
    if (/^\/explore\/(hot|recommend)$/.test(path)) {
      return { type: "list", areas: [{ key: "main", kind: "grid", container, paginate: false, page: 1 }] };
    }
    return { type: "other", areas: [] };
  },

  async loadArea(ctx, route, area, n) {
    const doc =
      n === area.page && ctx.liveDocument
        ? ctx.liveDocument
        : await ctx.queue.add(() => request(listUrl(ctx.location, n), { type: "doc" }), {
            priority: 90,
            bucket: route.favoritesPage ? "favorites" : "default",
          });
    const { items, last } = parseList(doc, location.href);
    for (const it of items) {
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
    return listUrl(loc, n);
  },

  reader: {
    async load(ctx, route) {
      const doc = ctx.liveDocument || (await ctx.queue.add(() => request(`/read/${route.galleryId}`, { type: "doc" }), { priority: 95 }));
      const r = parseReader(doc, route.galleryId, location.hostname);
      if (!r?.pages.length) throw new Error("no pages found on the reader page");
      return r;
    },
  },

  favorites: {
    available: loggedIn,
    /** Pages through /favorites/page/N (30 per page). */
    async loadAll(ctx, { state, onPage } = {}) {
      const ids = new Set(state?.ids || []);
      for (let p = state?.page || 1; p <= 200; p++) {
        if (p > 1) await new Promise((r) => setTimeout(r, 1500));
        const doc = await ctx.queue.add(() => request(p === 1 ? "/favorites" : `/favorites/page/${p}`, { type: "doc" }), {
          priority: 5,
          bucket: "favorites",
          retries: 1,
          keep: true,
        });
        if (!/^Favorites\b/.test(doc.title || "")) return null; // redirected: not logged in
        const { items, last } = parseList(doc, location.href);
        for (const it of items) ids.add(it.id);
        const done = p >= last || !items.length;
        onPage?.({ ids, page: p + 1, done });
        if (done) break;
      }
      return ids;
    },
    async check(ctx, id) {
      const doc = await ctx.queue.add(() => request(`/view/${id}`, { type: "doc" }), { priority: 70, key: `g:${id}` });
      return parseGallery(doc).fav;
    },
    /** The site's star toggles: post, and post again if it landed on the wrong side. */
    async set(ctx, id, on) {
      const star = () =>
        ctx.queue.add(() => request(`/ajax/star/${id}`, { method: "POST", type: "json" }), { priority: 99, bucket: "favorites", retries: 0 });
      let r = await star();
      if (!!r.starred !== on) r = await star();
      return !!r.starred;
    },
    watch(url, method) {
      const m = url.match(/\/ajax\/star\/(\d+)/);
      return m && method !== "GET" ? { id: m[1] } : null;
    },
    fromResponse(text) {
      try {
        return JSON.parse(text).starred;
      } catch {
        return undefined;
      }
    },
  },
};
