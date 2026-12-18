// settings: stored values over defaults, retired settings dropped.
import { test } from "node:test";
import assert from "node:assert/strict";

const { fromStored, DEFAULTS } = await import("../src/core/settings.js");

test("retired settings are dropped, current ones kept", () => {
  const s = fromStored({ cacheDays: 7, autoRemove: true, galleryDays: 10, keys: { load: "n", remove: "r" }, sites: { nhentai: { languages: ["en"] } } });
  assert.equal("cacheDays" in s, false);
  assert.equal("autoRemove" in s, false);
  assert.equal("remove" in s.keys, false);
  assert.equal(s.galleryDays, 10);
  assert.equal(s.keys.load, "n");
  assert.equal(s.keys.view, DEFAULTS.keys.view);
  assert.deepEqual(s.sites.nhentai.languages, ["en"]);
});

test("nothing stored gives the defaults", () => {
  assert.deepEqual(fromStored(undefined), DEFAULTS);
});

test("settings v2: the old default card size moves to auto, a chosen one stays", async () => {
  const { fromStored, cardSizeNow, NARROW_PX } = await import("../src/core/settings.js");
  assert.equal(fromStored({ version: 1, cardSize: "m" }).cardSize, "auto");
  assert.equal(fromStored({ version: 1, cardSize: "l" }).cardSize, "l");
  assert.equal(fromStored({ version: 1, cardSize: "s" }).cardSize, "s");
  assert.equal(fromStored({}).cardSize, "auto");
  assert.equal(fromStored({ version: 2, cardSize: "m" }).cardSize, "m", "chosen after v2");
  assert.equal(fromStored({ version: 1 }).version, 4);
  assert.equal(fromStored({ version: 2, readerPreload: 30 }).readerPreload, 20, "old default moves");
  assert.equal(fromStored({ version: 2, readerPreload: 12 }).readerPreload, 12);
  assert.equal(fromStored({ version: 3, readerPreload: 30 }).readerPreload, 30, "chosen after v3");
  assert.equal(fromStored({}).readerPreload, 20);
  assert.equal(fromStored({}).infiniteScroll, false);
  assert.equal(fromStored({}).readerRemember, true);
  assert.equal(cardSizeNow("auto", 390), "s");
  assert.equal(cardSizeNow("auto", NARROW_PX), "m");
  assert.equal(cardSizeNow("l", 390), "l");
});

test("settings v4: modes all / only, hide mode, renamed keys", () => {
  const old = fromStored({ version: 3, mode: "highlight", keys: { highlight: "h", only: "o", hide: "x" } });
  assert.equal(old.mode, "all");
  assert.equal(old.hideMode, "blur");
  assert.deepEqual([old.keys.all, old.keys.only, old.keys.hideMode], ["h", "o", "x"]);
  assert.equal("highlight" in old.keys, false);
  assert.equal("hide" in old.keys, false);
  const hide = fromStored({ version: 3, mode: "hide", keys: { highlight: "q", hide: "" } });
  assert.equal(hide.mode, "all");
  assert.equal(hide.hideMode, "remove");
  assert.equal(hide.keys.all, "q", "a changed key is kept");
  assert.equal(hide.keys.hideMode, "", "a cleared key stays cleared");
  assert.equal(fromStored({ version: 3, mode: "only" }).mode, "only");
  assert.equal(fromStored({ version: 4, mode: "bogus", hideMode: "x" }).mode, "all");
  assert.equal(fromStored({ version: 4, hideMode: "remove" }).hideMode, "remove");
});
