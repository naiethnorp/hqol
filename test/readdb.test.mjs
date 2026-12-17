// Reading progress store, against fake-indexeddb. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";

globalThis.IDBKeyRange = IDBKeyRange;
const { ReadDB, progressLabel } = await import("../src/core/readdb.js");

test("readdb: set, then a new instance loads it; sites are separate", async () => {
  const idb = new IDBFactory();
  await new ReadDB("nhentai", { idb }).set("5", 12, 42);
  await new ReadDB("koakuma", { idb }).set("5", 3, 10);
  const db = new ReadDB("nhentai", { idb });
  await db.load();
  assert.equal(db.get("5").page, 12);
  assert.equal(db.get("5").pages, 42);
  assert.equal(db.get("6"), null);
});

test("readdb: keeps the newest beyond the cap; clear forgets one site", async () => {
  const idb = new IDBFactory();
  let t = 0;
  const a = new ReadDB("s", { idb, now: () => ++t });
  for (const id of ["1", "2", "3"]) await a.set(id, 2, 9);
  await new ReadDB("other", { idb }).set("1", 4, 9);
  const b = new ReadDB("s", { idb, max: 2 });
  await b.load();
  assert.deepEqual([...b.map.keys()].sort(), ["2", "3"]);
  await b.clear();
  const c = new ReadDB("s", { idb });
  await c.load();
  assert.equal(c.map.size, 0);
  const o = new ReadDB("other", { idb });
  await o.load();
  assert.equal(o.get("1").page, 4);
});

test("progress label", () => {
  assert.equal(progressLabel(null, 10), null);
  assert.deepEqual(progressLabel({ page: 3, pages: 10 }, 10), { text: "3/10", done: false });
  assert.deepEqual(progressLabel({ page: 10, pages: 10 }, null), { text: "✓ 10p", done: true });
});
