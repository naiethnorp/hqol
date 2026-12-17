// settings: stored values over defaults, retired settings dropped.
import { test } from "node:test";
import assert from "node:assert/strict";

const { fromStored, DEFAULTS } = await import("../src/core/settings.js");

test("retired settings are dropped, current ones kept", () => {
  const s = fromStored({ cacheDays: 7, galleryDays: 10, keys: { load: "n" }, sites: { nhentai: { languages: ["en"] } } });
  assert.equal("cacheDays" in s, false);
  assert.equal(s.galleryDays, 10);
  assert.equal(s.keys.load, "n");
  assert.equal(s.keys.view, DEFAULTS.keys.view);
  assert.deepEqual(s.sites.nhentai.languages, ["en"]);
});

test("nothing stored gives the defaults", () => {
  assert.deepEqual(fromStored(undefined), DEFAULTS);
});
