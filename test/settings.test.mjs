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
  assert.equal(fromStored({ version: 1 }).version, 2);
  assert.equal(cardSizeNow("auto", 390), "s");
  assert.equal(cardSizeNow("auto", NARROW_PX), "m");
  assert.equal(cardSizeNow("l", 390), "l");
});
