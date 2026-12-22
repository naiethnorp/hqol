// Parser tests against saved fixtures. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { DOMParser } from "linkedom";

globalThis.DOMParser = DOMParser;

const fx = (p) => new URL(`./fixtures/${p}`, import.meta.url);
const read = (p) => readFileSync(fx(p), "utf8");
const doc = (p) => new DOMParser().parseFromString(read(p), "text/html");
const json = (p) => JSON.parse(read(p));

const nh = await import("../src/sites/nhentai.js");
const hn = await import("../src/sites/hentainexus.js");
const ko = await import("../src/sites/koakuma.js");
const { tagKey } = await import("../src/core/model.js");

test("nhentai: list entry -> item, tags + language from dictionary", () => {
  const popular = json("nhentai/api/popular.json");
  const dict = {};
  for (const t of json("nhentai/api/tags.json")) dict[t.id] = [t.type, t.name];
  const it = nh.itemFromEntry(popular[0], dict);
  assert.equal(it.id, String(popular[0].id));
  assert.equal(it.url, `/g/${popular[0].id}/`);
  assert.equal(it.pages, popular[0].num_pages);
  assert.match(it.thumb, /^https:\/\/t\d\.nhentai\.net\/galleries\//);
  assert.equal(it.language, "en");
  assert.ok(it.tags.length > 5);
  assert.ok(it.tags.every((t) => t.ns !== "language"));
  assert.ok(it.tags.some((t) => t.ns === "artist"));
});

test("nhentai: full gallery -> item", () => {
  const g = json("nhentai/api/gallery.json");
  const it = nh.itemFromGallery(g);
  assert.equal(it.id, String(g.id));
  assert.equal(it.pages, g.num_pages);
  assert.ok(it.tags.length > 0);
  assert.equal(it.language, "en");
});

test("nhentai: routes", () => {
  const r = (u) => nh.default.route(new URL(u));
  assert.deepEqual(r("https://nhentai.net/").areas.map((a) => a.key), ["popular", "main"]);
  assert.deepEqual(r("https://nhentai.net/?page=2").areas.map((a) => a.key), ["main"]);
  assert.equal(r("https://nhentai.net/search?q=x&page=3").areas[0].page, 3);
  assert.equal(r("https://nhentai.net/g/123/").type, "gallery");
  assert.equal(r("https://nhentai.net/g/123/4/").type, "reader");
  assert.equal(r("https://nhentai.net/g/123/4/").page, 4);
  assert.deepEqual(r("https://nhentai.net/tag/netorare/").tagRoute, { type: "tag", slug: "netorare" });
  assert.equal(r("https://nhentai.net/user/favorites").favoritesPage, true);
  assert.equal(r("https://nhentai.net/info/").type, "other");
});

test("nhentai: list API URLs", () => {
  const u = (s, n, ctx) => nh.listApiFor(new URL(s), n, ctx);
  assert.equal(u("https://nhentai.net/", 2), "/api/v2/galleries?page=2");
  assert.equal(u("https://nhentai.net/search?q=big+breasts&sort=popular", 1), "/api/v2/search?query=big%20breasts&sort=popular&page=1");
  assert.equal(u("https://nhentai.net/tag/netorare/?sort=popular-week", 3, { tagId: 8653 }), "/api/v2/galleries/tagged?tag_id=8653&sort=popular-week&page=3");
  assert.equal(u("https://nhentai.net/user/favorites", 4), "/api/v2/favorites?page=4");
});

test("nhentai: favorite watch", () => {
  const w = nh.default.favorites.watch;
  assert.deepEqual(w("https://nhentai.net/api/v2/galleries/5/favorite", "POST"), { id: "5", fav: true });
  assert.deepEqual(w("https://nhentai.net/api/v2/galleries/5/favorite", "DELETE"), { id: "5", fav: false });
  assert.equal(w("https://nhentai.net/api/v2/galleries/5/favorite", "GET"), null);
});

test("hentainexus: list page", () => {
  const { items, current, last } = hn.parseList(doc("hentainexus/home.html"), "https://hentainexus.com/");
  assert.ok(items.length >= 20, `items: ${items.length}`);
  assert.equal(current, 1);
  assert.ok(last > 100);
  const it = items[0];
  assert.match(it.id, /^\d+$/);
  assert.equal(it.url, `/view/${it.id}`);
  assert.ok(it.title.length > 0);
  assert.match(it.thumb, /^https:\/\/images\.hentainexus\.com\//);
  assert.equal(it.tags, null);
  const p2 = hn.parseList(doc("hentainexus/page2.html"), "https://hentainexus.com/page/2");
  assert.equal(p2.current, 2);
});

test("hentainexus: gallery page", () => {
  const g = hn.parseGallery(doc("hentainexus/gallery.html"));
  assert.equal(g.pages, 24);
  const keys = g.tags.map(tagKey);
  assert.ok(keys.includes("busty"), keys.join(","));
  assert.ok(keys.includes("big areolae"));
  assert.ok(keys.some((k) => k.startsWith("artist:")));
  assert.ok(keys.every((k) => !/\(\d/.test(k)), "no counts in names");
});


test("hentainexus: star state from data-starred", () => {
  const html = (v) => new DOMParser().parseFromString(`<html><body><a class="button star-button" data-gallery="1" data-starred="${v}"><span>x</span><span>Favorite</span></a></body></html>`, "text/html");
  assert.equal(hn.parseGallery(html("true")).fav, true);
  assert.equal(hn.parseGallery(html("false")).fav, false);
  assert.equal(hn.parseGallery(doc("hentainexus/gallery.html")).fav, undefined, "logged out: unknown");
});

test("hentainexus: routes and page links", () => {
  const site = hn.default;
  const loc = (u) => new URL(u, "https://hentainexus.com");
  const fav = site.route(loc("/favorites/page/3"));
  assert.equal(fav.favoritesPage, true);
  assert.equal(fav.areas[0].page, 3);
  assert.equal(site.route(loc("/favorites")).areas[0].page, 1);
  assert.equal(site.route(loc("/page/2?q=tag:netorare")).areas[0].page, 2);
  assert.equal(site.route(loc("/explore/hot")).areas[0].paginate, false);
  assert.equal(site.route(loc("/explore/categories")).type, "other");
  assert.equal(site.route(loc("/view/123")).type, "gallery");
  assert.deepEqual(site.route(loc("/read/123/007")), { type: "reader", galleryId: "123", page: 7, areas: [] });
  assert.equal(site.pageHref(loc("/favorites/page/3"), 1), "/favorites");
  assert.equal(site.pageHref(loc("/favorites"), 2), "/favorites/page/2");
  assert.equal(site.pageHref(loc("/?q=tag:x"), 2), "/page/2?q=tag:x");
  assert.equal(site.pageHref(loc("/page/4?q=tag:x"), 1), "/?q=tag:x");
  assert.equal(site.favorites.watch("https://hentainexus.com/ajax/star/55", "POST").id, "55");
  assert.equal(site.favorites.fromResponse('{"starred":false}'), false);
});

test("koakuma: gallery page tags (local fixture)", { skip: !existsSync(fx("koakuma/gallery.html")) }, () => {
  const g = ko.parseGallery(doc("koakuma/gallery.html"));
  const keys = g.tags.map(tagKey);
  assert.ok(keys.includes("female:monster girl"), keys.join(","));
  assert.ok(keys.includes("artist:karasu chan"));
  assert.equal(g.language, "en");
});

test("koakuma: list page (local fixture)", { skip: !existsSync(fx("koakuma/browse.html")) }, () => {
  const { items, last } = ko.parseList(doc("koakuma/browse.html"), "https://koakuma.moe/browse");
  assert.equal(items.length, 48);
  assert.ok(last > 100);
  const it = items[0];
  assert.equal(it.url, `/g/${it.id}`);
  assert.equal(it.language, "en");
  assert.ok(it.pages > 0);
  assert.ok(it.w && it.h);
});

test("koakuma: route + anubis detection", () => {
  const r = (u) => ko.default.route(new URL(u));
  assert.equal(r("https://koakuma.moe/browse?page=3").areas[0].page, 3);
  assert.equal(r("https://koakuma.moe/library").favoritesPage, true);
  assert.equal(r("https://koakuma.moe/g/5").type, "gallery");
  assert.equal(r("https://koakuma.moe/g/5/read/3").type, "reader");
  assert.equal(r("https://koakuma.moe/g/5/read/3").page, 3);
  assert.equal(r("https://koakuma.moe/g/5/download").type, "other");
  assert.ok(ko.default.isChallenge("<title>Making sure you&#39;re not a bot!</title>"));
  assert.ok(!ko.default.isChallenge("<html>normal</html>"));
});

test("koakuma: home page rows (local fixture)", { skip: !existsSync(fx("koakuma/home.html")) }, () => {
  const d = doc("koakuma/home.html");
  const areas = ko.homeAreas(d);
  assert.ok(areas.length >= 2, `areas ${areas.length}`);
  for (const a of areas) {
    const { items } = ko.parseList(d, "https://koakuma.moe/", { scope: a.scope });
    assert.ok(items.length > 0, `${a.key}: ${items.length}`);
  }
  const containers = areas.map((a) => a.scope(d));
  assert.equal(new Set(containers).size, containers.length, "each row has its own container");
});

test("model: every language with a country has an SVG flag", async () => {
  const { LANG_COUNTRY } = await import("../src/core/model.js");
  const { FLAG_SVGS } = await import("../src/view/flag-svgs.js");
  for (const [lang, cc] of Object.entries(LANG_COUNTRY)) {
    const s = FLAG_SVGS[cc.toLowerCase()];
    assert.ok(s?.startsWith("<svg ") && s.endsWith("</svg>"), `${lang} -> ${cc}`);
    assert.ok(!/xlink|<script|<image|https?:/.test(s), `${cc}: plain shapes only`);
  }
  assert.equal(LANG_COUNTRY.zxx, undefined);
});

test("nhentai: embedded SvelteKit API data (200 only, any parameter order)", { skip: !existsSync(fx("nhentai/language.html")) }, () => {
  const d = doc("nhentai/language.html");
  const tag = nh.embeddedApi(d, "/api/v2/tags/language/english");
  assert.equal(typeof tag?.id, "number");
  const list = nh.embeddedApi(d, `/api/v2/galleries/tagged?page=1&sort=date&tag_id=${tag.id}`);
  assert.ok(list.result.length > 0);
  assert.ok(Array.isArray(list.result[0].tag_ids));
  assert.equal(nh.embeddedApi(d, `/api/v2/galleries/tagged?tag_id=${tag.id}&sort=date&page=2`), null, "other page");
  assert.equal(nh.embeddedApi(null, "/api/v2/zones"), null);

  const bad = new DOMParser().parseFromString(
    `<script type="application/json" data-sveltekit-fetched data-url="/api/v2/galleries/popular">{"status":429,"statusText":"","headers":{},"body":"{\\"error\\":\\"Rate limit exceeded\\"}"}</script>`,
    "text/html",
  );
  assert.equal(nh.embeddedApi(bad, "/api/v2/galleries/popular"), null, "a 429 the server got is not data");
});

test("nhentai: reader pages from the embedded gallery", () => {
  const d = doc("nhentai/reader.html");
  const g = nh.embeddedApi(d, "/api/v2/galleries/706329");
  const r = nh.readerFromGallery(g);
  assert.equal(r.pages.length, g.num_pages);
  assert.equal(r.gallery, "/g/706329/");
  const p = r.pages[0];
  assert.equal(p.href, "/g/706329/1/");
  assert.match(p.src, /^https:\/\/i\d\.nhentai\.net\/galleries\/\d+\/1\./);
  assert.equal(p.alts.length, 3);
  assert.ok(p.w > 0 && p.h > 0);
  assert.match(p.thumb, /^https:\/\/t\d\.nhentai\.net\//);
  assert.ok(r.title.length > 0);
});

test("hentainexus: reader data decodes like the site's reader", () => {
  const expected = json("hentainexus/reader-expected.json");
  const r = hn.parseReader(doc("hentainexus/reader.html"), "22482");
  assert.equal(r.pages.length, expected.pageData.length);
  assert.equal(r.pages[0].src, expected.pageData[0].image_avif);
  assert.deepEqual(r.pages[0].alts, [expected.pageData[0].image_fallback]);
  assert.equal(r.pages[4].href, "/read/22482/005");
  assert.equal(r.title, "How to Win Over Your Longtime Friend");
  assert.equal(r.dir, "ltr");
  assert.equal(r.gallery, "/view/22482");
  assert.equal(hn.parseReader(doc("hentainexus/gallery.html"), "1"), null);
});

test("koakuma: reader pages (local fixture)", { skip: !existsSync(fx("koakuma/reader.html")) }, () => {
  const r = ko.parseReader(doc("koakuma/reader.html"), "31355");
  assert.equal(r.pages.length, 102);
  assert.equal(r.pages[0].href, "/g/31355/read/1");
  assert.equal(r.pages[101].href, "/g/31355/read/102");
  assert.ok(r.pages[0].w > 0 && r.pages[0].h > 0);
  assert.match(r.pages[0].src, /^https:\/\//);
  assert.equal(r.dir, null, "set by the site's JS from saved reader settings, so only the live page has it");
  assert.equal(r.gallery, "/g/31355");
  assert.ok(!/Koakuma$/.test(r.title));
});

test("koakuma: no reader on the Quick check page (local fixture)", { skip: !existsSync(fx("koakuma/reader-check.html")) }, () => {
  const d = doc("koakuma/reader-check.html");
  assert.equal(ko.parseReader(d, "31355"), null);
  assert.equal(ko.default.reader.ready(d), false);
});

test("nhentai: own reader settings: no forced preload, old 30 goes back to 3", async () => {
  const { fixReaderSettings, SITE_PRELOAD_DEFAULT } = await import("../src/sites/nhentai-reader.js");
  assert.equal(fixReaderSettings(null).preload, SITE_PRELOAD_DEFAULT, "fresh: the site's default");
  const old = { version: 2, preload: 30, turning_behavior: "left", zoom: 100 };
  assert.deepEqual(fixReaderSettings(JSON.stringify(old)), { ...old, preload: 3 });
  assert.equal(fixReaderSettings(JSON.stringify({ ...old, preload: 5 })), null, "the user's own choice stays");
  assert.equal(fixReaderSettings("not json"), null);
});
