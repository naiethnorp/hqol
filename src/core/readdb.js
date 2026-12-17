// Reading progress: the last page read per gallery, for the reader's "continue"
// and the "12/42" chip on cards. Its own IndexedDB database, not the gallery
// cache: that one forgets galleries not seen for a while, and this is the
// user's own data. Kept until it passes MAX_PER_SITE (oldest go first).
//
// Record: { k: "<site>:<id>", site, id, page, pages, at }
// Falls back to memory only (progress lasts for the tab) if IndexedDB is blocked.

import { log } from "./log.js";

const DB_NAME = "hqol-read";
const STORE = "read";
export const MAX_PER_SITE = 10000;

const req = (r) =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

function openDb(idb) {
  return new Promise((resolve, reject) => {
    const r = idb.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "k" });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error("IndexedDB blocked"));
  });
}

function done(tx) {
  return new Promise((res, rej) => {
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error);
  });
}

export class ReadDB {
  constructor(site, { idb = globalThis.indexedDB, now = Date.now, max = MAX_PER_SITE } = {}) {
    this.site = site;
    this.idb = idb;
    this.now = now;
    this.max = max;
    this.map = new Map();
    this.db = null;
    this._loading = null;
  }

  /** Load this site's progress into memory (once). */
  load() {
    return (this._loading ||= this._load());
  }

  async _load() {
    try {
      if (!this.idb) throw new Error("no IndexedDB");
      this.db = await openDb(this.idb);
      const range = IDBKeyRange.bound(`${this.site}:`, `${this.site}:\uffff`);
      const recs = await req(this.db.transaction(STORE).objectStore(STORE).getAll(range));
      recs.sort((a, b) => b.at - a.at);
      for (const r of recs.slice(0, this.max)) this.map.set(r.id, { page: r.page, pages: r.pages, at: r.at });
      const old = recs.slice(this.max);
      if (old.length) {
        const tx = this.db.transaction(STORE, "readwrite");
        for (const r of old) tx.objectStore(STORE).delete(r.k);
        await done(tx);
      }
    } catch (e) {
      log.debug("reading progress: IndexedDB unavailable, keeping it in memory", e?.message);
      this.db = null;
    }
    return this.map;
  }

  /** { page, pages, at } or null. Call after load(). */
  get(id) {
    return this.map.get(String(id)) || null;
  }

  async set(id, page, pages) {
    await this.load();
    const rec = { page, pages, at: this.now() };
    this.map.set(String(id), rec);
    if (!this.db) return;
    try {
      const tx = this.db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put({ k: `${this.site}:${id}`, site: this.site, id: String(id), ...rec });
      await done(tx);
    } catch (e) {
      log.debug("reading progress write failed", e?.message);
    }
  }

  /** Forget this site's progress. */
  async clear() {
    await this.load();
    this.map.clear();
    if (!this.db) return;
    const tx = this.db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(IDBKeyRange.bound(`${this.site}:`, `${this.site}:\uffff`));
    await done(tx);
  }
}

/** Card chip text for a progress record, or null. */
export function progressLabel(rec, pages) {
  if (!rec?.page) return null;
  const total = pages || rec.pages;
  if (total && rec.page >= total) return { text: `✓ ${total}p`, done: true };
  return { text: total ? `${rec.page}/${total}` : `p${rec.page}`, done: false };
}
