// ==UserScript==
// @name        HQoL
// @namespace   https://greasyfork.org/users/801832
// @version     1.4.1
// @description Your QoL H Tools
// @author      Naieth
// @license     AGPL-3.0-or-later
// @icon        https://raw.githubusercontent.com/naiethnorp/hqol/main/docs/logo-128.png
// @match       https://nhentai.net/*
// @match       https://hentainexus.com/*
// @match       https://koakuma.moe/*
// @connect     nhentai.net
// @connect     hentainexus.com
// @connect     koakuma.moe
// @grant       GM_xmlhttpRequest
// @grant       GM_getValue
// @grant       GM_setValue
// @grant       GM_deleteValue
// @grant       GM_registerMenuCommand
// @grant       GM_setClipboard
// @grant       GM_addValueChangeListener
// @run-at      document-start
// @noframes
// ==/UserScript==

(() => {
  // src/core/env.js
  var hasGM = typeof GM_getValue === "function";
  var hasGMXhr = typeof GM_xmlhttpRequest === "function";
  var pageWindow = typeof unsafeWindow !== "undefined" ? unsafeWindow : typeof window !== "undefined" ? window : globalThis;
  function gmGet(key, fallback) {
    try {
      if (hasGM) return GM_getValue(key, fallback);
      const raw = localStorage.getItem("hqol:gm:" + key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  }
  function gmSet(key, value) {
    try {
      if (hasGM) return GM_setValue(key, value);
      localStorage.setItem("hqol:gm:" + key, JSON.stringify(value));
    } catch {
    }
  }
  function gmListen(key, cb) {
    try {
      if (typeof GM_addValueChangeListener === "function") {
        GM_addValueChangeListener(key, (_name, _old, value, remote) => cb(value, remote));
      } else if (typeof addEventListener === "function") {
        addEventListener("storage", (e) => {
          if (e.key === "hqol:gm:" + key) cb(e.newValue == null ? void 0 : JSON.parse(e.newValue), true);
        });
      }
    } catch {
    }
  }
  function gmXhr(details) {
    return typeof GM_xmlhttpRequest === "function" ? GM_xmlhttpRequest(details) : null;
  }
  function gmMenu(label, fn) {
    if (typeof GM_registerMenuCommand === "function") GM_registerMenuCommand(label, fn);
  }
  async function gmClipboard(text) {
    try {
      if (typeof GM_setClipboard === "function") {
        GM_setClipboard(text, "text");
        return true;
      }
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  // src/core/events.js
  var Emitter = class {
    constructor() {
      this._handlers = /* @__PURE__ */ new Map();
    }
    on(type, fn) {
      if (!this._handlers.has(type)) this._handlers.set(type, /* @__PURE__ */ new Set());
      this._handlers.get(type).add(fn);
      return () => this.off(type, fn);
    }
    off(type, fn) {
      this._handlers.get(type)?.delete(fn);
    }
    emit(type, payload) {
      for (const fn of this._handlers.get(type) || []) {
        try {
          fn(payload);
        } catch (e) {
          console.error("[hqol] handler error", type, e);
        }
      }
    }
  };

  // src/core/dom.js
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === "class") el.className = Array.isArray(v) ? v.filter(Boolean).join(" ") : v;
        else if (k === "style" && typeof v === "object") {
          for (const [p, pv] of Object.entries(v)) p.startsWith("--") ? el.style.setProperty(p, pv) : el.style[p] = pv;
        } else if (k === "dataset") Object.assign(el.dataset, v);
        else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === "text") el.textContent = v;
        else if (k === "value" || k === "checked" || k === "selected" || k === "disabled" || k === "hidden") el[k] = v;
        else if (k in el && typeof v !== "string") el[k] = v;
        else el.setAttribute(k, v === true ? "" : v);
      }
    }
    append(el, children);
    return el;
  }
  function append(el, children) {
    for (const c of children.flat(Infinity)) {
      if (c == null || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
  }
  function svg(tag, attrs, ...children) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
    for (const c of children.flat()) if (c) el.append(c);
    return el;
  }
  function clear(el) {
    while (el.firstChild) el.firstChild.remove();
    return el;
  }
  function waitFor(selector, { root: root2 = document, timeout = 1e4 } = {}) {
    const found = root2.querySelector(selector);
    if (found) return Promise.resolve(found);
    return new Promise((resolve) => {
      const obs = new MutationObserver(() => {
        const el = root2.querySelector(selector);
        if (el) {
          obs.disconnect();
          clearTimeout(timer);
          resolve(el);
        }
      });
      obs.observe(root2 === document ? document.documentElement : root2, { childList: true, subtree: true });
      const timer = setTimeout(() => {
        obs.disconnect();
        resolve(null);
      }, timeout);
    });
  }
  function domReady() {
    if (document.readyState !== "loading") return Promise.resolve();
    return new Promise((r) => document.addEventListener("DOMContentLoaded", r, { once: true }));
  }
  function parseHTML(text) {
    return new DOMParser().parseFromString(text, "text/html");
  }
  var sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // src/core/log.js
  function storageFlag() {
    try {
      return localStorage.getItem("hqol:debug") === "1";
    } catch {
      return false;
    }
  }
  var debug = storageFlag();
  function setDebug(on) {
    debug = !!on || storageFlag();
  }
  var log = {
    debug: (...a) => debug && console.debug("[hqol]", ...a),
    info: (...a) => console.info("[hqol]", ...a),
    warn: (...a) => console.warn("[hqol]", ...a),
    error: (...a) => console.error("[hqol]", ...a)
  };

  // src/core/request.js
  var RequestError = class extends Error {
    /** kind: http | network | challenge | parse | aborted */
    constructor(message, { kind = "http", status = 0, retryAfter = 0, url = "" } = {}) {
      super(message);
      this.name = "RequestError";
      this.kind = kind;
      this.status = status;
      this.retryAfter = retryAfter;
      this.url = url;
    }
    get retryable() {
      return this.kind === "network" || this.status === 429 || this.status >= 500;
    }
  };
  var challengeCheck = null;
  function setChallengeCheck(fn) {
    challengeCheck = fn;
  }
  function sameOrigin(url) {
    try {
      return new URL(url, location.href).origin === location.origin;
    } catch {
      return true;
    }
  }
  function parseRetryAfter(v) {
    if (!v) return 0;
    const n = Number(v);
    if (!Number.isNaN(n)) return n * 1e3;
    const t = Date.parse(v);
    return Number.isNaN(t) ? 0 : Math.max(0, t - Date.now());
  }
  async function request(url, opts = {}) {
    const { method = "GET", headers = {}, body, type = "text", signal } = opts;
    const abs = new URL(url, location.href).href;
    let status, text, retryAfter;
    if (sameOrigin(abs) || !hasGMXhr) {
      let res;
      try {
        res = await fetch(abs, { method, headers, body, credentials: "include", signal });
      } catch (e) {
        if (e.name === "AbortError") throw new RequestError("aborted", { kind: "aborted", url: abs });
        throw new RequestError(e.message || "network error", { kind: "network", url: abs });
      }
      status = res.status;
      retryAfter = parseRetryAfter(res.headers.get("retry-after"));
      text = await res.text();
    } else {
      ({ status, text, retryAfter } = await new Promise((resolve, reject) => {
        const req4 = gmXhr({
          url: abs,
          method,
          headers,
          data: body,
          onload: (r) => {
            const m = /^retry-after:\s*(.+)$/im.exec(r.responseHeaders || "");
            resolve({ status: r.status, text: r.responseText, retryAfter: parseRetryAfter(m?.[1]) });
          },
          onerror: () => reject(new RequestError("network error", { kind: "network", url: abs })),
          ontimeout: () => reject(new RequestError("timeout", { kind: "network", url: abs }))
        });
        signal?.addEventListener("abort", () => {
          req4?.abort?.();
          reject(new RequestError("aborted", { kind: "aborted", url: abs }));
        });
      }));
    }
    if (challengeCheck && typeof text === "string" && challengeCheck(text, abs)) {
      throw new RequestError("bot check page (open the site in a tab to pass it)", { kind: "challenge", status, url: abs });
    }
    if (status < 200 || status >= 300) {
      throw new RequestError(`HTTP ${status}`, { status, retryAfter, url: abs });
    }
    if (type === "json") {
      try {
        return JSON.parse(text);
      } catch {
        throw new RequestError("bad JSON", { kind: "parse", status, url: abs });
      }
    }
    if (type === "doc") return parseHTML(text);
    return text;
  }
  var Queue = class extends Emitter {
    /** pace: a SharedPace, so the spacing and 429 pauses count across tabs. */
    constructor({ concurrency = 2, delay = 300, retries = 3, backoff = 1500, pace = null } = {}) {
      super();
      this.pace = pace;
      this.concurrency = concurrency;
      this.delay = delay;
      this.retries = retries;
      this.backoff = backoff;
      this.pending = [];
      this.byKey = /* @__PURE__ */ new Map();
      this.running = 0;
      this.lastStart = 0;
      this.paused = /* @__PURE__ */ new Map();
      this.done = 0;
      this.failed = 0;
      this.generation = 0;
      this.solving = null;
      this.onChallenge = null;
    }
    get size() {
      return this.pending.length + this.running;
    }
    stats() {
      return { pending: this.pending.length, running: this.running, done: this.done, failed: this.failed };
    }
    /**
     * add(fn, { priority, key, bucket, retries })
     * bucket: requests that share a server rate limit. A 429 pauses only its bucket.
     * retries: override the queue default (0 = give up at once).
     * keep: survives clear(), for background work that isn't tied to the page
     *   (loading favorites); clear() is meant for the page being left.
     */
    add(fn, { priority = 0, key, bucket = "default", retries, keep = false } = {}) {
      if (key && this.byKey.has(key)) {
        const t = this.byKey.get(key);
        if (keep) t.keep = true;
        if (priority > t.priority) {
          t.priority = priority;
          this._sort();
        }
        return t.promise;
      }
      const task = { fn, priority, key, bucket, retries: retries ?? this.retries, attempts: 0, gen: this.generation, keep };
      task.promise = new Promise((resolve, reject) => {
        task.resolve = resolve;
        task.reject = reject;
      });
      task.promise.catch(() => {
      });
      if (key) this.byKey.set(key, task);
      this.pending.push(task);
      this._sort();
      this.emit("change", this.stats());
      this._pump();
      return task.promise;
    }
    bump(key, priority) {
      const t = this.byKey.get(key);
      if (t && priority > t.priority) {
        t.priority = priority;
        this._sort();
      }
    }
    /**
     * Drop everything waiting except `keep` tasks; running tasks finish but
     * their results are ignored by callers that check generation.
     */
    clear() {
      this.generation++;
      const kept = [];
      for (const t of this.pending) {
        if (t.keep) kept.push(t);
        else t.reject(new RequestError("cancelled", { kind: "aborted" }));
      }
      this.pending = kept;
      for (const [k, t] of this.byKey) if (!t.keep) this.byKey.delete(k);
      this.emit("change", this.stats());
    }
    /** Still wanted: queued since the last clear(), or kept across it. */
    _live(task) {
      return task.keep || task.gen === this.generation;
    }
    _sort() {
      this.pending.sort((a, b) => b.priority - a.priority);
    }
    _pauseOf(bucket) {
      const until = Math.max(this.paused.get(bucket) || 0, this.pace?.pauseOf(bucket) || 0);
      return until > Date.now() ? until : 0;
    }
    /** Next runnable task (its bucket isn't paused), or the time to wait. */
    _next() {
      let soonest = Infinity;
      for (let i = 0; i < this.pending.length; i++) {
        const until = this._pauseOf(this.pending[i].bucket);
        if (!until) return { index: i };
        soonest = Math.min(soonest, until);
      }
      return { wait: soonest - Date.now() };
    }
    async _pump() {
      if (this._pumping) return;
      this._pumping = true;
      try {
        while (this.pending.length && this.running < this.concurrency) {
          if (this.solving) await this.solving;
          const spacing = this.lastStart + this.delay - Date.now();
          if (spacing > 0) await sleep(spacing);
          if (!this.pending.length) break;
          let next = this._next();
          if (next.index != null && this.pace) {
            await this.pace.claim(this.delay);
            if (this.solving || !this.pending.length) continue;
            next = this._next();
          }
          if (next.index == null) {
            clearTimeout(this._wake);
            this._wake = setTimeout(() => this._pump(), Math.max(50, next.wait));
            break;
          }
          const [task] = this.pending.splice(next.index, 1);
          this.lastStart = Date.now();
          this.running++;
          this._run(task);
        }
      } finally {
        this._pumping = false;
      }
    }
    async _run(task) {
      try {
        const value = await task.fn();
        this.done++;
        this._finish(task);
        task.resolve(value);
      } catch (e) {
        const err = e instanceof RequestError ? e : new RequestError(e?.message || String(e), { kind: "parse" });
        if (err.kind === "challenge" && this.onChallenge && !task.challengeTried && this._live(task)) {
          task.challengeTried = true;
          if (!this.solving) {
            this.emit("challenge", { url: err.url });
            this.solving = Promise.resolve(this.onChallenge(err.url)).catch(() => false).finally(() => this.solving = null);
          }
          this.running--;
          this.solving.then(() => this._requeue(task));
          return;
        }
        if (err.status === 429) {
          const pause = Math.max(err.retryAfter || 0, this.backoff * 2 ** task.attempts);
          this.paused.set(task.bucket, Date.now() + pause);
          this.pace?.pause(task.bucket, Date.now() + pause);
          this.emit("ratelimit", { bucket: task.bucket, ms: pause });
        }
        if (err.retryable && task.attempts < task.retries && this._live(task)) {
          task.attempts++;
          const wait = err.status === 429 ? 0 : Math.max(err.retryAfter, this.backoff * 2 ** (task.attempts - 1));
          log.debug("retry", err.url, err.status, `in ${wait}ms`);
          this.running--;
          setTimeout(() => this._requeue(task), wait);
          return;
        }
        this.failed++;
        this._finish(task);
        task.reject(err);
      }
      this.running--;
      this.emit("change", this.stats());
      this._pump();
    }
    /** Put a retrying task back, unless the queue was cleared meanwhile (the page it was for is gone). */
    _requeue(task) {
      if (!this._live(task)) {
        this._finish(task);
        task.reject(new RequestError("cancelled", { kind: "aborted" }));
        this.emit("change", this.stats());
        return;
      }
      this.pending.push(task);
      this._sort();
      this._pump();
    }
    _finish(task) {
      if (task.key && this.byKey.get(task.key) === task) this.byKey.delete(task.key);
    }
  };

  // src/core/tagdb.js
  var DB_NAME = "hqol-tags";
  var STORE = "tags";
  var UNKNOWN_TTL = 30 * 24 * 3600 * 1e3;
  var LEGACY_KEY = "tags";
  var LEGACY_TTL = 30 * 24 * 3600 * 1e3;
  var req = (r) => new Promise((resolve, reject) => {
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
  var isUnknown = (id, v) => v?.[1] === `#${id}`;
  var TagDB = class {
    /** cache: the site's Cache (old dictionary, and the fallback). */
    constructor(site2, { idb = globalThis.indexedDB, cache = null, now = Date.now } = {}) {
      this.site = site2;
      this.idb = idb;
      this.cache = cache;
      this.now = now;
      this.dict = null;
      this.db = null;
      this._loading = null;
    }
    /** The dictionary as a plain object (the same object every time). */
    load() {
      return this._loading || (this._loading = this._load());
    }
    async _load() {
      const dict = {};
      try {
        if (!this.idb) throw new Error("no IndexedDB");
        this.db = await openDb(this.idb);
        const range = IDBKeyRange.bound(`${this.site}:`, `${this.site}:￿`);
        const recs = await req(this.db.transaction(STORE).objectStore(STORE).getAll(range));
        const cutoff = this.now() - UNKNOWN_TTL;
        for (const r of recs) if (!(isUnknown(r.id, r.v) && r.at < cutoff)) dict[r.id] = r.v;
        const legacy = this.cache?.get(LEGACY_KEY);
        if (legacy) {
          const moved = Object.entries(legacy).filter(([id]) => !(id in dict));
          for (const [id, v] of moved) dict[id] = v;
          await this._write(moved);
          this.cache.delete(LEGACY_KEY);
          log.debug("tag dictionary moved to IndexedDB", moved.length);
        }
      } catch (e) {
        log.debug("tag dictionary: IndexedDB unavailable, using localStorage", e?.message);
        this.db = null;
        Object.assign(dict, this.cache?.get(LEGACY_KEY) || {});
      }
      this.dict = dict;
      return dict;
    }
    /** Add entries [[id, [type, name]], ...] to the dictionary and store them. */
    async put(entries) {
      const dict = await this.load();
      for (const [id, v] of entries) dict[id] = v;
      if (!entries.length) return;
      if (this.db) {
        try {
          await this._write(entries);
          return;
        } catch (e) {
          log.debug("tag dictionary write failed", e?.message);
        }
      }
      this.cache?.set(LEGACY_KEY, dict, LEGACY_TTL);
    }
    async _write(entries) {
      if (!entries.length) return;
      const tx = this.db.transaction(STORE, "readwrite");
      const st = tx.objectStore(STORE);
      const at = this.now();
      for (const [id, v] of entries) st.put({ k: `${this.site}:${id}`, site: this.site, id: String(id), v, at });
      await new Promise((res, rej) => {
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error);
        tx.onabort = () => rej(tx.error);
      });
    }
  };

  // src/core/model.js
  var PLAIN_NS = /* @__PURE__ */ new Set(["", "tag", "tags", "female", "male", "mixed", "other", "misc"]);
  var AUTHOR_NS = /* @__PURE__ */ new Set(["artist", "group", "circle"]);
  function authorKey(name) {
    return `author:${name}`;
  }
  function isAuthorKey(key) {
    const ns = key.slice(0, Math.max(0, key.indexOf(":")));
    return ns === "author" || AUTHOR_NS.has(ns);
  }
  function tagKey(t) {
    return !t.ns || t.ns === "tag" ? t.name : `${t.ns}:${t.name}`;
  }
  function normName(s) {
    return String(s || "").toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ").trim();
  }
  function makeTag(ns, name) {
    return { ns: normName(ns) || "tag", name: normName(name) };
  }
  function highlightsOf(item, highlightTags) {
    if (!item.tags) return [];
    const names = new Set(item.tags.filter((t) => PLAIN_NS.has(t.ns)).map((t) => t.name));
    return highlightTags.filter((w) => names.has(normName(w.name)));
  }
  function authorsOf(item, list) {
    if (!item.tags) return [];
    const names = new Set(item.tags.filter((t) => AUTHOR_NS.has(t.ns)).map((t) => t.name));
    return list.filter((w) => names.has(normName(w.name)));
  }
  var LANGUAGES = {
    en: "English",
    ja: "Japanese",
    zh: "Chinese",
    ko: "Korean",
    es: "Spanish",
    fr: "French",
    de: "German",
    pt: "Portuguese",
    ru: "Russian",
    vi: "Vietnamese",
    th: "Thai",
    id: "Indonesian",
    zxx: "No text",
    other: "Other"
  };
  var LANG_COUNTRY = {
    en: "GB",
    ja: "JP",
    zh: "CN",
    ko: "KR",
    es: "ES",
    fr: "FR",
    de: "DE",
    pt: "BR",
    ru: "RU",
    vi: "VN",
    th: "TH",
    id: "ID"
  };
  var LANG_ALIASES = {
    english: "en",
    gb: "en",
    us: "en",
    japanese: "ja",
    jp: "ja",
    chinese: "zh",
    cn: "zh",
    korean: "ko",
    kr: "ko",
    spanish: "es",
    french: "fr",
    german: "de",
    portuguese: "pt",
    russian: "ru",
    vietnamese: "vi",
    thai: "th",
    indonesian: "id",
    "no text": "zxx",
    speechless: "zxx"
  };
  function normLang(v) {
    const s = normName(v);
    if (!s) return null;
    if (LANG_ALIASES[s]) return LANG_ALIASES[s];
    if (LANGUAGES[s]) return s;
    return "other";
  }

  // src/sites/common.js
  function cookie(name) {
    try {
      const m = document.cookie.match(new RegExp(`(?:^|; )${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}=([^;]*)`));
      return m ? decodeURIComponent(m[1]) : null;
    } catch {
      return null;
    }
  }
  function withParam(loc, key, value) {
    const sp = new URLSearchParams(loc.search);
    if (value == null) sp.delete(key);
    else sp.set(key, String(value));
    const q = sp.toString();
    return loc.pathname + (q ? `?${q}` : "");
  }
  function intFrom(s) {
    const m = String(s ?? "").replace(/[,.\s](?=\d{3}\b)/g, "").match(/\d+/);
    return m ? parseInt(m[0], 10) : null;
  }
  function absUrl(href, base) {
    try {
      return new URL(href, base || location.href).href;
    } catch {
      return href;
    }
  }
  function maxPageFromLinks(root2, selector, re) {
    let max = 0;
    for (const a of root2.querySelectorAll(selector)) {
      const m = (a.getAttribute("href") || "").match(re);
      if (m) max = Math.max(max, parseInt(m[1], 10));
      const t = parseInt((a.textContent || "").trim(), 10);
      if (!Number.isNaN(t) && /^\d+$/.test((a.textContent || "").trim())) max = Math.max(max, t);
    }
    return max || null;
  }

  // src/sites/nhentai-reader.js
  var SITE_PRELOAD_MAX = 5;
  var SITE_PRELOAD_DEFAULT = 3;
  var READER_DEFAULTS = {
    version: 2,
    preload: SITE_PRELOAD_DEFAULT,
    turning_behavior: "left",
    image_scaling: "fit-horizontal",
    jump_on_turn: "image",
    scroll_speed: 5,
    zoom: 100
  };
  function fixReaderSettings(raw, defaults = READER_DEFAULTS) {
    if (raw == null) return { ...defaults };
    let s;
    try {
      s = JSON.parse(raw);
    } catch {
      return null;
    }
    if (s && typeof s.preload === "number" && s.preload > SITE_PRELOAD_MAX) return { ...s, preload: SITE_PRELOAD_DEFAULT };
    return null;
  }
  function ensureReaderDefaults(defaults = READER_DEFAULTS) {
    try {
      const fixed = fixReaderSettings(localStorage.getItem("reader"), defaults);
      if (fixed) localStorage.setItem("reader", JSON.stringify(fixed));
    } catch {
    }
  }

  // src/core/highlight.js
  var MAX_CODE = 32;
  var HEART = "M50 88C20 66 0 48 0 26C0 11 12 0 26 0C37 0 45 6 50 14C55 6 63 0 74 0C88 0 100 11 100 26C100 48 80 66 50 88Z";
  var NTR_ICON = "data:image/svg+xml," + encodeURIComponent(
    [
      `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">`,
      `<mask id="moon">`,
      `<rect width="64" height="64" fill="#fff"/>`,
      `<circle cx="38" cy="25" r="24.5" fill="#000"/>`,
      `<path transform="translate(21.5 7) scale(.41)" d="${HEART}" fill="#000" stroke="#000" stroke-width="12" stroke-linejoin="round"/>`,
      `</mask>`,
      `<mask id="crack">`,
      `<rect width="64" height="64" fill="#fff"/>`,
      `<polyline points="42,2 42,12 36.5,19 45,26 37.5,35 41,48" fill="none" stroke="#000" stroke-width="4.5"/>`,
      `</mask>`,
      `<g fill="#fff">`,
      `<circle cx="27" cy="35" r="26" mask="url(#moon)"/>`,
      `<g mask="url(#crack)">`,
      `<path transform="translate(21.5 7) scale(.41)" d="${HEART}"/>`,
      `</g>`,
      `</g>`,
      `</svg>`
    ].join("")
  );
  function defaultHighlights(extra = []) {
    return [
      { name: "netorare", code: NTR_ICON, color: "#e5484d" },
      // white icon: needs a colored chip
      ...extra,
      { name: "vanilla", code: "" }
    ];
  }
  function defaultHidden() {
    return [{ name: "yaoi", code: "" }];
  }
  function siteHidden(site2) {
    return site2.hiddenTags || defaultHidden();
  }
  function shownAs(e) {
    return e.code || e.name;
  }
  var COLOR = /^#[0-9a-f]{6}$/i;
  function isImageCode(code) {
    return /^(https?:\/\/\S+|data:image\/[a-z+.-]+[;,]\S*)$/i.test(code || "");
  }
  function cleanEntry(e) {
    const name = normName(e?.name || "");
    if (!name) return null;
    let code = String(e.code ?? "").trim();
    if (!isImageCode(code)) code = [...code].slice(0, MAX_CODE).join("");
    const color = COLOR.test(e.color || "") ? e.color.toLowerCase() : "";
    return { name, code, color, enabled: e.enabled !== false };
  }
  function cleanList(list) {
    const out = [];
    const seen = /* @__PURE__ */ new Set();
    for (const e of Array.isArray(list) ? list : []) {
      const c = cleanEntry(e);
      if (c && !seen.has(c.name)) {
        seen.add(c.name);
        out.push(c);
      }
    }
    return out;
  }
  function activeList(list) {
    return cleanList(list).filter((e) => e.enabled);
  }
  function textOn(color) {
    if (!COLOR.test(color || "")) return "";
    const n = parseInt(color.slice(1), 16);
    const lum = (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255;
    return lum > 0.6 ? "#000" : "#fff";
  }
  function exportList(site2, list, kind = "highlight-tags") {
    return JSON.stringify({ hqol: kind, site: site2, tags: cleanList(list) }, null, 2);
  }
  function importList(text) {
    const data = JSON.parse(text);
    const list = Array.isArray(data) ? data : data?.tags;
    if (!Array.isArray(list)) throw new Error("no tag list in the file");
    return cleanList(list);
  }

  // src/sites/nhentai.js
  var API = "/api/v2";
  var READY_TIMEOUT_MS = 5e3;
  function waitFor2(test, ms) {
    if (test()) return Promise.resolve();
    return new Promise((resolve) => {
      const done2 = () => {
        obs.disconnect();
        clearTimeout(timer);
        resolve();
      };
      const obs = new MutationObserver(() => test() && done2());
      obs.observe(document.documentElement, { childList: true, subtree: true });
      const timer = setTimeout(done2, ms);
    });
  }
  var TAG_ROUTES = ["tag", "artist", "character", "parody", "group", "language", "category"];
  var THUMB_SERVERS = ["https://t1.nhentai.net", "https://t2.nhentai.net", "https://t3.nhentai.net", "https://t4.nhentai.net"];
  var IMAGE_SERVERS = ["https://i1.nhentai.net", "https://i2.nhentai.net", "https://i3.nhentai.net", "https://i4.nhentai.net"];
  var LANG_SKIP = /* @__PURE__ */ new Set(["translated", "rewrite"]);
  var TAG_CHUNK = 100;
  var FAV_PAGE_LIMIT = 200;
  var SEL = {
    // Home / tag pages: .index-container. Search (and other newer pages): a plain
    // .container holding a results header + sort, then .gallery-grid: replace only the grid.
    main: ".container.index-container:not(.index-popular), #content > .container:not(.index-container) > .gallery-grid",
    popular: ".container.index-container.index-popular",
    related: "#related-container",
    favorites: "#favcontainer",
    pagination: "section.pagination"
  };
  function authHeaders() {
    const token = cookie("access_token");
    return token ? { Authorization: `User ${token}` } : {};
  }
  function api(path, opts = {}) {
    return request(path.startsWith("/") ? path : `${API}/${path}`, {
      type: "json",
      ...opts,
      headers: { Accept: "application/json", ...authHeaders(), ...opts.headers }
    });
  }
  function tagDB(ctx) {
    return ctx.tagDB || (ctx.tagDB = new TagDB("nhentai", { cache: ctx.cache }));
  }
  async function resolveTagIds(ctx, ids) {
    const db = tagDB(ctx);
    const dict = await db.load();
    const missing = [...new Set(ids.map(String))].filter((id) => !(id in dict));
    for (let i = 0; i < missing.length; i += TAG_CHUNK) {
      const chunk = missing.slice(i, i + TAG_CHUNK);
      const list = await ctx.queue.add(() => api(`${API}/tags/ids?ids=${chunk.join(",")}`), { priority: 50 });
      const got = new Map((list || []).map((t) => [String(t.id), [t.type, t.name]]));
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
  function itemFromEntry(e, dict) {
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
      status: "ok"
    };
  }
  function itemFromGallery(g) {
    const { tags, language } = tagsFrom((g.tags || []).map((t) => [t.type, t.name]));
    return {
      id: String(g.id),
      url: `/g/${g.id}/`,
      title: g.title?.english || g.title?.pretty || g.title?.japanese || `#${g.id}`,
      altTitle: g.title?.japanese || null,
      ...g.thumbnail?.path ? thumbUrls(g.id, g.thumbnail.path) : { thumb: null },
      w: g.thumbnail?.width || null,
      h: g.thumbnail?.height || null,
      pages: g.num_pages ?? null,
      favorites: g.num_favorites ?? null,
      language,
      tags,
      fav: null,
      status: "ok"
    };
  }
  function serverUrls(servers, id, path) {
    const n = servers.length;
    const first = Number(id) % n;
    return servers.map((_, i) => `${servers[(first + i) % n]}/${path}`);
  }
  function readerFromGallery(g) {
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
          thumb: p.thumbnail ? serverUrls(THUMB_SERVERS, id, p.thumbnail)[0] : null
        };
      })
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
  function sameApiUrl(a, b) {
    const ua = new URL(a, "https://x"), ub = new URL(b, "https://x");
    const q = (u) => [...u.searchParams].map(([k, v]) => `${k}=${v}`).sort().join("&");
    return ua.pathname === ub.pathname && q(ua) === q(ub);
  }
  function embeddedApi(doc, url) {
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
  function listApiFor(loc, n, ctx) {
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
  var nhentai_default = {
    id: "nhentai",
    name: "nhentai",
    meta: {
      matches: ["https://nhentai.net/*"],
      connect: ["nhentai.net"]
    },
    match: (loc) => loc.host === "nhentai.net",
    // SvelteKit hydrates the server's HTML on load and walks its DOM to do it: an
    // <hqol-root> in there before that makes hydration fail, and the site then
    // redraws the page from scratch, dropping our areas. Its root component adds
    // #svelte-announcer once mounted, so mount after that (or after a timeout).
    ready: () => waitFor2(() => document.getElementById("svelte-announcer"), READY_TIMEOUT_MS),
    queue: { concurrency: 2, delay: 250 },
    capabilities: { favorites: true, favCount: true, language: true, pageCount: true, pagination: true },
    highlightTags: defaultHighlights(),
    isChallenge(text) {
      return text.length < 2e4 && /<title>Just a moment|cf-chl-|challenge-platform/i.test(text);
    },
    route(loc) {
      const path = loc.pathname.replace(/\/+$/, "") || "/";
      const page = currentPage(loc);
      let m;
      if (m = path.match(/^\/g\/(\d+)\/(\d+)$/)) return { type: "reader", galleryId: m[1], page: parseInt(m[2], 10), areas: [] };
      if (m = path.match(/^\/g\/(\d+)$/)) {
        return {
          type: "gallery",
          galleryId: m[1],
          areas: [{ key: "related", kind: "row", title: "More like this", container: SEL.related, paginate: false }]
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
        ...extra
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
        data = embeddedApi(ctx.liveDocument, url) || await ctx.queue.add(() => api(url), { priority: 90 });
        data = { result: data.result || data, num_pages: 1 };
      } else if (area.key === "related") {
        data = await ctx.queue.add(() => api(`${API}/galleries/${route.galleryId}/related`), { priority: 80 });
        data = { result: data.result || data, num_pages: 1 };
      } else {
        if (route.tagRoute && ctx.tagId == null) {
          const tagUrl = `${API}/tags/${route.tagRoute.type}/${encodeURIComponent(route.tagRoute.slug)}`;
          const t = embeddedApi(ctx.liveDocument, tagUrl) || await ctx.queue.add(() => api(tagUrl), { priority: 95 });
          ctx.tagId = t.id;
        }
        const url = listApiFor(loc, n, ctx);
        if (!url) throw new Error("no API for this page");
        const bucket = route.favoritesPage ? "favorites" : "default";
        data = embeddedApi(ctx.liveDocument, url) || await ctx.queue.add(() => api(url), { priority: 90, key: url, bucket });
      }
      const entries = data.result || [];
      const dict = await resolveTagIds(ctx, entries.flatMap((e) => e.tag_ids || []));
      const items = entries.map((e) => itemFromEntry(e, dict));
      if (route.favoritesPage) items.forEach((it) => it.fav = true);
      return { items, page: { current: n, last: data.num_pages || n } };
    },
    needsInfo: () => false,
    /** Site extras per page. Returns a cleanup function. */
    onPage(ctx, route) {
      ensureReaderDefaults();
      return null;
    },
    reader: {
      // Four image servers: one that's slow for a page gets swapped for the next.
      stallMs: 1e4,
      async load(ctx, route) {
        const url = `${API}/galleries/${route.galleryId}`;
        const g = embeddedApi(ctx.liveDocument, url) || await ctx.queue.add(() => api(url), { priority: 95, key: `g:${route.galleryId}` });
        return readerFromGallery(g);
      }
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
          if (p > 1) await new Promise((r) => setTimeout(r, 4e3));
          const data = await ctx.queue.add(() => api(`${API}/favorites?page=${p}`), { priority: 5, bucket: "favorites", retries: 0, keep: true });
          for (const e of data.result || []) ids.add(String(e.id));
          const done2 = p >= (data.num_pages || 1);
          onPage?.({ ids, page: p + 1, done: done2 });
          if (done2) break;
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
          retries: 0
        });
        return on;
      },
      /** Site request -> { id, fav? } when it changes a favorite. */
      watch(url, method) {
        const m = url.match(/\/api\/v2\/galleries\/(\d+)\/favorite(?:\?|$)/);
        if (!m || method === "GET") return null;
        return { id: m[1], fav: method === "POST" ? true : method === "DELETE" ? false : void 0 };
      }
    }
  };

  // src/sites/hentainexus.js
  var SEL2 = {
    grid: ".columns.is-multiline",
    card: '.column > a[href^="/view/"]',
    pagination: "nav.pagination"
  };
  var NS_ROWS = { artist: "artist", magazine: "magazine", parody: "parody", publisher: "publisher", circle: "group", event: "event" };
  function parseList(doc, base) {
    const items = [];
    for (const a of doc.querySelectorAll(`${SEL2.grid} ${SEL2.card}`)) {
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
        status: "idle"
      });
    }
    const cur = doc.querySelector('nav.pagination [aria-current="page"]');
    const current = intFrom(cur?.textContent) || 1;
    const last = maxPageFromLinks(doc, "nav.pagination a.pagination-link", /\/page\/(\d+)/) || current;
    return { items, current, last };
  }
  function parseGallery(doc) {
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
    const star = doc.querySelector(".star-button[data-gallery]");
    if (star) out.fav = star.getAttribute("data-starred") === "true";
    return out;
  }
  function decodeReaderData(b64, hostname) {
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
      for (let b = 0; b < 8; b++) c = c & 1 ? c >>> 1 ^ 12 : c >>> 1;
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
  function parseReader(doc, id, hostname = "hentainexus.com") {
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
      }
      const pages = data.filter((p) => p.image_source || p.image_avif || p.image_fallback).map((p) => {
        const urls = [p.image_source, p.image_avif, p.image_fallback].filter(Boolean);
        return { href: `/read/${id}/${p.url_label}`, label: p.url_label, src: urls[0], alts: urls.slice(1), w: null, h: null, thumb: null };
      });
      return { title, gallery: `/view/${id}`, dir: opts.direction === "rtl" ? "rtl" : opts.direction === "ltr" ? "ltr" : null, pages };
    }
    return null;
  }
  function pagedList(path) {
    const m = path.match(/^(\/favorites)?(?:\/page\/(\d+))?$/);
    return m ? { prefix: m[1] || "", page: parseInt(m[2] || "1", 10) } : null;
  }
  function listUrl(loc, n) {
    const path = loc.pathname.replace(/\/+$/, "") || "/";
    const list = pagedList(path === "/" ? "" : path);
    if (!list) return path + loc.search;
    return (n <= 1 ? list.prefix || "/" : `${list.prefix}/page/${n}`) + loc.search;
  }
  var loggedIn = () => typeof document !== "undefined" && !!document.querySelector('a[href="/logout"]');
  var hentainexus_default = {
    id: "hentainexus",
    name: "HentaiNexus",
    meta: {
      matches: ["https://hentainexus.com/*"],
      connect: ["hentainexus.com"]
    },
    match: (loc) => loc.host === "hentainexus.com",
    queue: { concurrency: 2, delay: 400 },
    capabilities: { favorites: true, language: false, pageCount: true, pagination: true },
    highlightTags: defaultHighlights(),
    isChallenge(text) {
      return text.length < 2e4 && /<title>Just a moment|cf-chl-/i.test(text);
    },
    route(loc) {
      const path = loc.pathname.replace(/\/+$/, "") || "/";
      let m;
      if (m = path.match(/^\/view\/(\d+)$/)) return { type: "gallery", galleryId: m[1], areas: [] };
      if (m = path.match(/^\/read\/(\d+)(?:\/(\d+))?$/)) return { type: "reader", galleryId: m[1], page: parseInt(m[2] || "1", 10), areas: [] };
      const container = `section.section > .container ${SEL2.grid}`;
      const list = pagedList(path === "/" ? "" : path);
      if (list) {
        const fav = list.prefix === "/favorites";
        return {
          type: fav ? "favorites" : "list",
          favoritesPage: fav,
          areas: [{ key: "main", kind: "grid", container, hide: [SEL2.pagination], paginate: true, page: list.page }]
        };
      }
      if (/^\/explore\/(hot|recommend)$/.test(path)) {
        return { type: "list", areas: [{ key: "main", kind: "grid", container, paginate: false, page: 1 }] };
      }
      return { type: "other", areas: [] };
    },
    async loadArea(ctx, route, area, n) {
      const doc = n === area.page && ctx.liveDocument ? ctx.liveDocument : await ctx.queue.add(() => request(listUrl(ctx.location, n), { type: "doc" }), {
        priority: 90,
        bucket: route.favoritesPage ? "favorites" : "default"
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
        const doc = ctx.liveDocument || await ctx.queue.add(() => request(`/read/${route.galleryId}`, { type: "doc" }), { priority: 95 });
        const r = parseReader(doc, route.galleryId, location.hostname);
        if (!r?.pages.length) throw new Error("no pages found on the reader page");
        return r;
      }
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
            keep: true
          });
          if (!/^Favorites\b/.test(doc.title || "")) return null;
          const { items, last } = parseList(doc, location.href);
          for (const it of items) ids.add(it.id);
          const done2 = p >= last || !items.length;
          onPage?.({ ids, page: p + 1, done: done2 });
          if (done2) break;
        }
        return ids;
      },
      async check(ctx, id) {
        const doc = await ctx.queue.add(() => request(`/view/${id}`, { type: "doc" }), { priority: 70, key: `g:${id}` });
        return parseGallery(doc).fav;
      },
      /** The site's star toggles: post, and post again if it landed on the wrong side. */
      async set(ctx, id, on) {
        const star = () => ctx.queue.add(() => request(`/ajax/star/${id}`, { method: "POST", type: "json" }), { priority: 99, bucket: "favorites", retries: 0 });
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
          return void 0;
        }
      }
    }
  };

  // src/core/challenge.js
  function solveInIframe(url, { isChallengeTitle = (t) => /not a bot/i.test(t), timeout = 45e3 } = {}) {
    return new Promise((resolve) => {
      const f = document.createElement("iframe");
      f.setAttribute("aria-hidden", "true");
      f.tabIndex = -1;
      f.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;right:0;bottom:0;border:0;";
      f.src = url;
      let sawChallenge = false;
      const started = Date.now();
      const done2 = (ok) => {
        clearInterval(timer);
        f.remove();
        log.debug("challenge", ok ? "passed" : "not passed", `${Date.now() - started}ms`);
        resolve(ok);
      };
      const timer = setInterval(() => {
        let title = null;
        try {
          title = f.contentDocument?.title ?? null;
        } catch {
          title = null;
        }
        if (title && isChallengeTitle(title)) sawChallenge = true;
        else if (sawChallenge || title && f.contentDocument?.readyState === "complete") done2(true);
        if (Date.now() - started > timeout) done2(false);
      }, 400);
      (document.body || document.documentElement).append(f);
    });
  }

  // src/sites/koakuma.js
  var LANG_SKIP2 = /* @__PURE__ */ new Set(["translated", "rewrite"]);
  var CARD = "article[data-gallery-card]";
  function jsonApi(url, opts = {}) {
    return request(url, { type: "json", ...opts, headers: { Accept: "application/vnd.api+json", ...opts.headers } });
  }
  function homeAreas(doc) {
    const out = [];
    doc.querySelectorAll("k-carousel[aria-labelledby]").forEach((c) => {
      const id = c.getAttribute("aria-labelledby");
      const title = doc.getElementById(id)?.textContent.trim() || id;
      out.push({ key: id.replace(/-title$/, ""), title, scope: (d) => d.querySelector(`k-carousel[aria-labelledby="${id}"]`) });
    });
    if (doc.querySelector("#latest-row")) out.push({ key: "latest-row", title: "Latest uploads", scope: (d) => d.querySelector("#latest-row") });
    return out;
  }
  function findGrid(doc, opts = {}) {
    const root2 = opts.scope ? opts.scope(doc) : doc;
    if (!root2) return null;
    const cards = [...root2.querySelectorAll(CARD)];
    if (!cards.length) return null;
    let el = cards[0].parentElement;
    while (el && !cards.every((c) => el.contains(c))) el = el.parentElement;
    return el;
  }
  function parseList2(doc, base, opts = {}) {
    const grid = findGrid(doc, opts);
    const items = [];
    const seen = /* @__PURE__ */ new Set();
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
        status: "idle"
      });
    }
    const sp = new URLSearchParams(base ? new URL(base).search : "");
    const current = parseInt(sp.get("page") || "1", 10) || 1;
    const last = maxPageFromLinks(doc, 'a[href*="page="]', /[?&]page=(\d+)/) || current;
    return { items, current, last: Math.max(last, current) };
  }
  function parseGallery2(doc) {
    const tags = [];
    let language = null;
    const seen = /* @__PURE__ */ new Set();
    for (const a of doc.querySelectorAll('[data-tag] a[href^="/tags/"][title]')) {
      const title = a.getAttribute("title");
      const i = title.indexOf(":");
      const ns = i > 0 ? title.slice(0, i) : "tag";
      const name = i > 0 ? title.slice(i + 1) : title;
      const key = `${ns}:${name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (ns === "language") {
        if (!LANG_SKIP2.has(name.toLowerCase()) && !language) language = normLang(name);
        continue;
      }
      tags.push(makeTag(ns, name));
    }
    if (!tags.length) {
      for (const dd of doc.querySelectorAll("dt[data-namespace] + dd")) {
        const ns = dd.previousElementSibling.getAttribute("data-namespace");
        for (const a of dd.querySelectorAll('a[href^="/tags/"]')) {
          const name = a.querySelector("span")?.textContent.trim() || a.textContent.trim();
          if (ns === "language") {
            if (!LANG_SKIP2.has(name.toLowerCase()) && !language) language = normLang(name);
          } else tags.push(makeTag(ns, name));
        }
      }
    }
    const out = { tags, status: "ok" };
    if (language) out.language = language;
    return out;
  }
  function parseReader2(doc, id) {
    const links = [...doc.querySelectorAll("a[data-reader-preview][data-src]")];
    if (!links.length) return null;
    const pages = links.map((a) => ({
      n: intFrom(a.getAttribute("data-reader-preview")),
      href: a.getAttribute("href") || `/g/${id}/read/${a.getAttribute("data-reader-preview")}`,
      src: a.getAttribute("data-src"),
      alts: [],
      w: intFrom(a.getAttribute("data-width")),
      h: intFrom(a.getAttribute("data-height")),
      thumb: null
    })).sort((x, y) => x.n - y.n);
    const dir = doc.querySelector("k-reader")?.getAttribute("data-direction");
    const title = (doc.querySelector("title")?.textContent || "").replace(/\s*-\s*Koakuma\s*$/, "").trim();
    return { title, gallery: `/g/${id}`, dir: dir === "rtl" || dir === "ltr" ? dir : null, pages };
  }
  function csrfToken() {
    return document.querySelector('meta[name="csrf-token"]')?.getAttribute("content") || "";
  }
  var koakuma_default = {
    id: "koakuma",
    name: "Koakuma",
    meta: {
      matches: ["https://koakuma.moe/*"],
      connect: ["koakuma.moe"]
    },
    match: (loc) => loc.host === "koakuma.moe",
    // 120 reads/min per IP for visitors -> stay under it.
    queue: { concurrency: 1, delay: 650 },
    capabilities: { favorites: true, language: true, pageCount: true, pagination: true },
    highlightTags: defaultHighlights(),
    isChallenge(text) {
      return text.length < 4e4 && /Making sure you(?:&#39;|')re not a bot|anubis_challenge|id="anubis/i.test(text);
    },
    /** Anubis: let the browser solve it in a hidden iframe, then retry. */
    solveChallenge: (url) => solveInIframe(url),
    route(loc) {
      const path = loc.pathname.replace(/\/+$/, "") || "/";
      let m;
      if (m = path.match(/^\/g\/(\d+)$/)) return { type: "gallery", galleryId: m[1], areas: [] };
      if (m = path.match(/^\/g\/(\d+)\/read\/(\d+)$/)) return { type: "reader", galleryId: m[1], page: parseInt(m[2], 10), areas: [] };
      const page = parseInt(new URLSearchParams(loc.search).get("page") || "1", 10) || 1;
      const list = (extra = {}) => ({
        type: "list",
        ...extra,
        // widen: the page sits in a 1440px main column; let our grid use the page width.
        areas: [{ key: "main", kind: "grid", container: findGrid, hide: ['nav[aria-label^="Pages"]'], paginate: true, widen: true, page }]
      });
      if (path === "/browse" || path === "/popular") return list();
      if (path === "/library") return list({ favoritesPage: true });
      if (/^\/(tags|categories|collections)\/[^/]+$/.test(path)) return list();
      if (path === "/") {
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
            page: 1
          }))
        };
      }
      return { type: "other", areas: [] };
    },
    async loadArea(ctx, route, area, n) {
      const href = withParam(ctx.location, "page", n === 1 && !new URLSearchParams(ctx.location.search).has("page") ? null : n);
      const doc = n === area.page && ctx.liveDocument ? ctx.liveDocument : await ctx.queue.add(() => request(href, { type: "doc" }), { priority: 90 });
      const { items, last } = parseList2(doc, absUrl(href), area.sectionOpts);
      for (const it of items) {
        if (route.favoritesPage) it.fav = true;
      }
      return { items, page: { current: n, last } };
    },
    needsInfo: (item) => item.tags == null,
    async fetchInfo(ctx, item, priority = 20) {
      const doc = await ctx.queue.add(() => request(item.url, { type: "doc" }), { priority, key: `g:${item.id}` });
      return parseGallery2(doc);
    },
    parseGalleryPage: (doc) => parseGallery2(doc),
    pageHref(loc, n) {
      return withParam(loc, "page", n);
    },
    reader: {
      // A daily Cloudflare "Quick check" page comes first at the same URL: leave it
      // alone. Passing it loads the real reader, a new page.
      ready: (doc) => !!doc.querySelector("a[data-reader-preview]"),
      async load(ctx, route) {
        const doc = ctx.liveDocument || await ctx.queue.add(() => request(`/g/${route.galleryId}/read/1`, { type: "doc" }), { priority: 95 });
        const r = parseReader2(doc, route.galleryId);
        if (!r) throw new Error("the reader isn't open yet (Quick check)");
        return r;
      }
    },
    favorites: {
      available: () => true,
      async loadAll(ctx) {
        const ids = /* @__PURE__ */ new Set();
        let url = "/api/v1/me/favorites?page[size]=48&page[number]=1&include=";
        for (let i = 0; url && i < 100; i++) {
          let data;
          try {
            data = await ctx.queue.add(() => jsonApi(url), { priority: 5, bucket: "favorites", retries: 0, keep: true });
          } catch (e) {
            if (e.status === 401 || e.status === 403) return null;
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
        const opts = on ? {
          method: "POST",
          headers,
          body: JSON.stringify({ data: { type: "favorites", relationships: { gallery: { data: { type: "galleries", id: String(id) } } } } })
        } : { method: "DELETE", headers };
        await ctx.queue.add(() => jsonApi(on ? "/api/v1/me/favorites" : `/api/v1/me/favorites/${id}`, { ...opts, type: "text" }), {
          priority: 99,
          bucket: "favorites",
          retries: 0
        });
        return on;
      },
      watch(url, method) {
        if (method === "GET") return null;
        const m = url.match(/\/me\/favorites\/(\d+)/) || url.match(/\/g\/(\d+)\/favou?rite/);
        if (m) return { id: m[1], fav: method === "DELETE" ? false : void 0 };
        return /\/me\/favorites(?:\?|$)/.test(url) ? { id: null } : null;
      }
    }
  };

  // src/sites/index.js
  var sites = [nhentai_default, hentainexus_default, koakuma_default];
  function findSite(loc) {
    return sites.find((s) => s.match(loc)) || null;
  }

  // src/core/hooks.js
  var listeners = /* @__PURE__ */ new Set();
  var installed = false;
  function onSiteResponse(test, cb) {
    const entry = { test, cb };
    listeners.add(entry);
    return () => listeners.delete(entry);
  }
  function matching(url, method) {
    const out = [];
    for (const l of listeners) {
      try {
        if (typeof l.test === "function" ? l.test(url, method) : l.test.test(url)) out.push(l);
      } catch (e) {
        log.error("hook test", e);
      }
    }
    return out;
  }
  function dispatch(hits, info) {
    for (const { cb } of hits) {
      try {
        cb(info);
      } catch (e) {
        log.error("hook listener", e);
      }
    }
  }
  function installHooks() {
    if (installed) return;
    installed = true;
    const w = pageWindow;
    try {
      const origFetch = w.fetch;
      w.fetch = function(input, init) {
        const p = origFetch.apply(this, arguments);
        try {
          const url = typeof input === "string" ? input : input?.url || String(input);
          const method = (init?.method || input?.method || "GET").toUpperCase();
          p.then((res) => {
            const abs = new URL(url, location.href).href;
            log.debug("site request", method, abs, res.status);
            const hits = matching(abs, method);
            if (!hits.length) return;
            res.clone().text().then((text) => dispatch(hits, { url: abs, method, status: res.status, text })).catch(() => {
            });
          }).catch(() => {
          });
        } catch {
        }
        return p;
      };
    } catch (e) {
      log.warn("fetch hook failed", e);
    }
    try {
      const X = w.XMLHttpRequest.prototype;
      const origOpen = X.open;
      X.open = function(method, url) {
        try {
          this.addEventListener("load", () => {
            const abs = new URL(url, location.href).href;
            const m = String(method).toUpperCase();
            log.debug("site request", m, abs, this.status);
            const hits = matching(abs, m);
            if (!hits.length) return;
            let text = "";
            try {
              text = this.responseType === "" || this.responseType === "text" ? this.responseText : "";
            } catch {
            }
            dispatch(hits, { url: abs, method: m, status: this.status, text });
          });
        } catch {
        }
        return origOpen.apply(this, arguments);
      };
    } catch (e) {
      log.warn("xhr hook failed", e);
    }
  }

  // src/core/pace.js
  var sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  var SharedPace = class {
    constructor(name, { storage = globalThis.localStorage, locks = globalThis.navigator?.locks } = {}) {
      this.key = `hqol:${name}:pace`;
      this.storage = storage;
      this.locks = locks;
    }
    _get(k) {
      try {
        return Number(this.storage?.getItem(`${this.key}:${k}`)) || 0;
      } catch {
        return 0;
      }
    }
    _set(k, v) {
      try {
        this.storage?.setItem(`${this.key}:${k}`, String(v));
      } catch {
      }
    }
    /** Wait until `delay` ms have passed since the last start in any tab, then take the slot. */
    claim(delay) {
      const take = async () => {
        const wait = this._get("next") - Date.now();
        if (wait > 0) await sleep2(Math.min(wait, delay));
        this._set("next", Date.now() + delay);
      };
      return this.locks ? this.locks.request(this.key, take) : take();
    }
    /** The time the bucket's pause ends, or 0 if it isn't paused. */
    pauseOf(bucket) {
      const until = this._get(`pause:${bucket}`);
      return until > Date.now() ? until : 0;
    }
    pause(bucket, until) {
      if (until > this._get(`pause:${bucket}`)) this._set(`pause:${bucket}`, until);
    }
  };

  // src/core/storage.js
  var CACHE_VERSION = 2;
  var VERSION_KEY = "hqol:cache-version";
  var Cache = class {
    constructor(site2) {
      this.prefix = `hqol:${site2}:`;
      try {
        if (localStorage.getItem(VERSION_KEY) !== String(CACHE_VERSION)) {
          this.clearAll();
          localStorage.setItem(VERSION_KEY, String(CACHE_VERSION));
        }
      } catch {
      }
    }
    get(key) {
      try {
        const raw = localStorage.getItem(this.prefix + key);
        if (raw == null) return void 0;
        const { v, e } = JSON.parse(raw);
        if (e && e < Date.now()) {
          localStorage.removeItem(this.prefix + key);
          return void 0;
        }
        return v;
      } catch {
        return void 0;
      }
    }
    /** ttl in ms; 0 = no expiry. */
    set(key, value, ttl = 0) {
      const raw = JSON.stringify({ v: value, e: ttl ? Date.now() + ttl : 0 });
      try {
        localStorage.setItem(this.prefix + key, raw);
      } catch (e) {
        log.warn("cache full, pruning", e?.name);
        this.prune(true);
        try {
          localStorage.setItem(this.prefix + key, raw);
        } catch {
        }
      }
    }
    delete(key) {
      try {
        localStorage.removeItem(this.prefix + key);
      } catch {
      }
    }
    keys() {
      const out = [];
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k?.startsWith(this.prefix)) out.push(k);
        }
      } catch {
      }
      return out;
    }
    /** Remove expired entries; with `aggressive`, also the oldest half of the rest. */
    prune(aggressive = false) {
      const now = Date.now();
      const live = [];
      for (const k of this.keys()) {
        try {
          const { e } = JSON.parse(localStorage.getItem(k));
          if (e && e < now) localStorage.removeItem(k);
          else if (!k.startsWith(this.prefix + "g:")) live.push([k, e || Infinity]);
        } catch {
          localStorage.removeItem(k);
        }
      }
      if (aggressive) {
        live.sort((a, b) => a[1] - b[1]);
        live.slice(0, Math.ceil(live.length / 2)).forEach(([k]) => localStorage.removeItem(k));
      }
    }
    clearAll() {
      try {
        const all = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k?.startsWith("hqol:") && k !== VERSION_KEY && !k.startsWith("hqol:gm:") && k !== "hqol:debug") all.push(k);
        }
        all.forEach((k) => localStorage.removeItem(k));
      } catch {
      }
    }
  };

  // src/core/gallerydb.js
  var DB_NAME2 = "hqol";
  var DB_VERSION = 1;
  var STORE2 = "galleries";
  var DAY = 24 * 3600 * 1e3;
  var REFRESH_AFTER = 90 * DAY;
  var GONE_TTL = DAY;
  var TOUCH_EVERY = 12 * 3600 * 1e3;
  var PRUNE_EVERY = DAY;
  var req2 = (r) => new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  function openDb2(idb) {
    return new Promise((resolve, reject) => {
      const r = idb.open(DB_NAME2, DB_VERSION);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains(STORE2)) {
          const s = db.createObjectStore(STORE2, { keyPath: "k" });
          s.createIndex("site_seen", ["site", "seen"]);
        }
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error("IndexedDB blocked"));
    });
  }
  var IdbBackend = class {
    constructor(idb) {
      this.ready = openDb2(idb);
    }
    async getMany(keys) {
      const db = await this.ready;
      const st = db.transaction(STORE2).objectStore(STORE2);
      return Promise.all(keys.map((k) => req2(st.get(k))));
    }
    async putMany(recs) {
      const db = await this.ready;
      const tx = db.transaction(STORE2, "readwrite");
      const st = tx.objectStore(STORE2);
      for (const r of recs) st.put(r);
      await new Promise((res, rej) => {
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error);
        tx.onabort = () => rej(tx.error);
      });
    }
    /** Delete this site's records not seen since `cutoff`, then the least recently seen beyond `max`. */
    async prune(site2, cutoff, max) {
      const db = await this.ready;
      const tx = db.transaction(STORE2, "readwrite");
      const idx = tx.objectStore(STORE2).index("site_seen");
      let removed = 0;
      await new Promise((res, rej) => {
        const c = idx.openCursor(IDBKeyRange.bound([site2, 0], [site2, cutoff]));
        c.onsuccess = () => {
          const cur = c.result;
          if (!cur) return res();
          cur.delete();
          removed++;
          cur.continue();
        };
        c.onerror = () => rej(c.error);
      });
      const range = IDBKeyRange.bound([site2, -Infinity], [site2, Infinity]);
      const count = await req2(idx.count(range));
      let extra = count - max;
      if (extra > 0) {
        await new Promise((res, rej) => {
          const c = idx.openCursor(range);
          c.onsuccess = () => {
            const cur = c.result;
            if (!cur || extra <= 0) return res();
            cur.delete();
            removed++;
            extra--;
            cur.continue();
          };
          c.onerror = () => rej(c.error);
        });
      }
      return removed;
    }
    async stats(site2) {
      const db = await this.ready;
      const idx = db.transaction(STORE2).objectStore(STORE2).index("site_seen");
      let count = 0;
      let bytes = 0;
      await new Promise((res, rej) => {
        const c = idx.openCursor(IDBKeyRange.bound([site2, -Infinity], [site2, Infinity]));
        c.onsuccess = () => {
          const cur = c.result;
          if (!cur) return res();
          count++;
          bytes += JSON.stringify(cur.value).length;
          cur.continue();
        };
        c.onerror = () => rej(c.error);
      });
      return { count, bytes };
    }
    async clear(site2) {
      const db = await this.ready;
      const tx = db.transaction(STORE2, "readwrite");
      const idx = tx.objectStore(STORE2).index("site_seen");
      await new Promise((res, rej) => {
        const c = idx.openCursor(IDBKeyRange.bound([site2, -Infinity], [site2, Infinity]));
        c.onsuccess = () => {
          const cur = c.result;
          if (!cur) return res();
          cur.delete();
          cur.continue();
        };
        c.onerror = () => rej(c.error);
      });
    }
  };
  var LsBackend = class {
    constructor(site2) {
      this.prefix = `hqol:${site2}:g:`;
    }
    _key(k) {
      return this.prefix + k.slice(k.indexOf(":") + 1);
    }
    _all() {
      const out = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k?.startsWith(this.prefix)) out.push(k);
      }
      return out;
    }
    async getMany(keys) {
      return keys.map((k) => {
        try {
          return JSON.parse(localStorage.getItem(this._key(k)) || "null") || void 0;
        } catch {
          return void 0;
        }
      });
    }
    async putMany(recs) {
      for (const r of recs) {
        try {
          localStorage.setItem(this._key(r.k), JSON.stringify(r));
        } catch {
          await this.prune(r.site, Infinity, Math.floor(this._all().length / 2));
          try {
            localStorage.setItem(this._key(r.k), JSON.stringify(r));
          } catch {
          }
        }
      }
    }
    async prune(site2, cutoff, max) {
      const live = [];
      let removed = 0;
      for (const k of this._all()) {
        let seen = 0;
        try {
          seen = JSON.parse(localStorage.getItem(k)).seen || 0;
        } catch {
        }
        if (seen <= cutoff) {
          localStorage.removeItem(k);
          removed++;
        } else live.push([k, seen]);
      }
      live.sort((a, b) => a[1] - b[1]);
      for (const [k] of live.slice(0, Math.max(0, live.length - max))) {
        localStorage.removeItem(k);
        removed++;
      }
      return removed;
    }
    async stats() {
      const keys = this._all();
      return { count: keys.length, bytes: keys.reduce((n, k) => n + (localStorage.getItem(k)?.length || 0), 0) };
    }
    async clear() {
      this._all().forEach((k) => localStorage.removeItem(k));
    }
  };
  var MemBackend = class {
    async getMany(keys) {
      return keys.map(() => void 0);
    }
    async putMany() {
    }
    async prune() {
      return 0;
    }
    async stats() {
      return { count: 0, bytes: 0 };
    }
    async clear() {
    }
  };
  function pickBackend(site2, idb) {
    try {
      if (idb) return new IdbBackend(idb);
    } catch (e) {
      log.warn("IndexedDB unavailable", e);
    }
    try {
      localStorage.length;
      return new LsBackend(site2);
    } catch {
      return new MemBackend();
    }
  }
  var GalleryDB = class {
    /** @param site site id; @param opts.idb indexedDB factory (tests); opts.now clock (tests) */
    constructor(site2, { idb = globalThis.indexedDB, now = () => Date.now(), backend } = {}) {
      this.site = site2;
      this.now = now;
      this.mem = /* @__PURE__ */ new Map();
      this.dirty = /* @__PURE__ */ new Map();
      this.backend = backend || pickBackend(site2, idb);
      if (this.backend instanceof IdbBackend) {
        this.backend.ready.catch((e) => {
          log.warn("IndexedDB failed, using localStorage", e?.message || e);
          this.backend = pickBackend(site2, null);
        });
      }
    }
    _k(id) {
      return `${this.site}:${id}`;
    }
    /** Load records for these ids into memory (and mark them seen). */
    async load(ids) {
      const want = [...new Set(ids.map(String))].filter((id) => !this.mem.has(id));
      if (want.length) {
        let recs = [];
        try {
          recs = await this.backend.getMany(want.map((id) => this._k(id)));
        } catch (e) {
          log.warn("gallery cache read failed", e?.message || e);
        }
        want.forEach((id, i) => {
          if (!this.mem.has(id)) this.mem.set(id, recs[i] || null);
        });
      }
      this.touch(ids);
    }
    /** Sync read after load(): { info, stale } | { gone: true } | undefined. */
    peek(id) {
      const r = this.mem.get(String(id));
      if (!r) return void 0;
      const now = this.now();
      if (r.gone) return now - r.fetched < GONE_TTL ? { gone: true } : void 0;
      return { info: r.v, stale: now - r.fetched > REFRESH_AFTER };
    }
    put(id, info) {
      const now = this.now();
      this._write({ k: this._k(id), site: this.site, id: String(id), v: info, seen: now, fetched: now });
    }
    putGone(id) {
      const now = this.now();
      this._write({ k: this._k(id), site: this.site, id: String(id), v: null, gone: true, seen: now, fetched: now });
    }
    /** Restart the expiry clock of records that showed up again. */
    touch(ids) {
      const now = this.now();
      for (const id of ids) {
        const r = this.mem.get(String(id));
        if (r && !r.gone && now - r.seen > TOUCH_EVERY) this._write({ ...r, seen: now });
      }
    }
    _write(rec) {
      this.mem.set(rec.id, rec);
      this.dirty.set(rec.k, rec);
      if (!this.flushTimer) this.flushTimer = setTimeout(() => this.flush(), 300);
    }
    async flush() {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
      if (!this.dirty.size) return;
      const recs = [...this.dirty.values()];
      this.dirty.clear();
      try {
        await this.backend.putMany(recs);
      } catch (e) {
        log.warn("gallery cache write failed", e?.message || e);
      }
    }
    /** Drop records not seen for `days`, then the least recently seen beyond `max`. */
    async prune({ days, max, force = false } = {}) {
      const mark = `hqol:${this.site}:pruned`;
      const now = this.now();
      try {
        if (!force && now - Number(localStorage.getItem(mark) || 0) < PRUNE_EVERY) return 0;
        localStorage.setItem(mark, String(now));
      } catch {
      }
      await this.flush();
      try {
        const n = await this.backend.prune(this.site, now - days * DAY, max);
        if (n) log.debug("gallery cache pruned", n);
        return n;
      } catch (e) {
        log.warn("gallery cache prune failed", e?.message || e);
        return 0;
      }
    }
    async stats() {
      await this.flush();
      return this.backend.stats(this.site);
    }
    async clear() {
      this.mem.clear();
      this.dirty.clear();
      await this.backend.clear(this.site);
    }
  };

  // src/core/readdb.js
  var DB_NAME3 = "hqol-read";
  var STORE3 = "read";
  var MAX_PER_SITE = 1e4;
  var req3 = (r) => new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  function openDb3(idb) {
    return new Promise((resolve, reject) => {
      const r = idb.open(DB_NAME3, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE3, { keyPath: "k" });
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
  var ReadDB = class extends Emitter {
    constructor(site2, { idb = globalThis.indexedDB, now = Date.now, max = MAX_PER_SITE, broadcast = typeof BroadcastChannel === "function" } = {}) {
      super();
      this.site = site2;
      this.idb = idb;
      this.now = now;
      this.max = max;
      this.map = /* @__PURE__ */ new Map();
      this.db = null;
      this._loading = null;
      this.channel = null;
      if (broadcast) {
        try {
          this.channel = new BroadcastChannel(`hqol-read:${site2}`);
          this.channel.onmessage = (e) => this._remote(e.data);
        } catch {
          this.channel = null;
        }
      }
    }
    /** A change made in another tab (already stored): take it into memory. */
    _remote(msg) {
      if (!msg) return;
      if (msg.clear) {
        this.map.clear();
        this.emit("change", { all: true });
      } else if (msg.id) {
        this.map.set(String(msg.id), { page: msg.page, pages: msg.pages, at: msg.at });
        this.emit("change", { id: String(msg.id) });
      }
    }
    _post(msg) {
      try {
        this.channel?.postMessage(msg);
      } catch {
      }
    }
    close() {
      this.channel?.close();
      this.channel = null;
    }
    /** Load this site's progress into memory (once). */
    load() {
      return this._loading || (this._loading = this._load());
    }
    async _load() {
      try {
        if (!this.idb) throw new Error("no IndexedDB");
        this.db = await openDb3(this.idb);
        const range = IDBKeyRange.bound(`${this.site}:`, `${this.site}:￿`);
        const recs = await req3(this.db.transaction(STORE3).objectStore(STORE3).getAll(range));
        recs.sort((a, b) => b.at - a.at);
        for (const r of recs.slice(0, this.max)) this.map.set(r.id, { page: r.page, pages: r.pages, at: r.at });
        const old = recs.slice(this.max);
        if (old.length) {
          const tx = this.db.transaction(STORE3, "readwrite");
          for (const r of old) tx.objectStore(STORE3).delete(r.k);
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
      this.emit("change", { id: String(id) });
      if (this.db) {
        try {
          const tx = this.db.transaction(STORE3, "readwrite");
          tx.objectStore(STORE3).put({ k: `${this.site}:${id}`, site: this.site, id: String(id), ...rec });
          await done(tx);
        } catch (e) {
          log.debug("reading progress write failed", e?.message);
        }
      }
      this._post({ id: String(id), ...rec });
    }
    /** Forget this site's progress. */
    async clear() {
      await this.load();
      this.map.clear();
      this.emit("change", { all: true });
      if (this.db) {
        const tx = this.db.transaction(STORE3, "readwrite");
        tx.objectStore(STORE3).delete(IDBKeyRange.bound(`${this.site}:`, `${this.site}:￿`));
        await done(tx);
      }
      this._post({ clear: true });
    }
  };
  function progressLabel(rec, pages) {
    if (!rec?.page) return null;
    const total = pages || rec.pages;
    if (total && rec.page >= total) return { text: `✓ ${total}p`, done: true };
    return { text: total ? `${rec.page}/${total}` : `p${rec.page}`, done: false };
  }

  // src/core/settings.js
  var KEY = "settings";
  var SETTINGS_VERSION = 5;
  var DEFAULTS = {
    version: SETTINGS_VERSION,
    enabled: true,
    // use the HQoL view (false = site's own view)
    mode: "all",
    // all (highlight ticked tags) | only (only galleries with them)
    hideMode: "blur",
    // galleries with a hidden tag: blur | remove
    cardSize: "auto",
    // auto (small on narrow screens, else medium) | s | m | l
    theme: "auto",
    // auto | dark | light
    showTitle: true,
    hoverPreview: true,
    hoverDelay: 350,
    infiniteScroll: false,
    panelOpen: false,
    authorPanelOpen: false,
    shortcuts: true,
    keys: {
      all: "h",
      only: "o",
      hideMode: "x",
      // blur / remove hidden galleries
      panel: "t",
      authors: "a",
      load: "l",
      prev: "ArrowLeft",
      next: "ArrowRight",
      view: "v",
      settings: "s",
      readerMode: "m",
      readerFit: "f",
      readerGrid: "g",
      readerBack: "b"
    },
    readerMode: "single",
    // single | strip
    readerFit: "auto",
    // auto (height for single, width for strip) | width | height | original
    readerDir: "auto",
    // auto (the site's) | ltr | rtl
    readerPreload: 20,
    // pages loaded ahead
    readerRemember: true,
    // keep the last page read per gallery (continue, "12/42" on cards)
    sort: "default",
    // default | pages-asc | pages-desc | highlight-first | fav-first | favs-desc (sites with favorite counts)
    galleryDays: 30,
    // forget gallery info not seen for this many days
    galleryMax: 2e4,
    // per site; least recently seen go first
    queueDelay: 0,
    // extra ms between requests (added to the site default)
    debug: false,
    sites: {}
  };
  var SITE_DEFAULTS = {
    highlightTags: null,
    // null = use the adapter's defaults; else [{name, code}]
    hiddenTags: null,
    // null = the adapter's hiddenTags, else defaultHidden(); same entries as highlightTags
    highlightAuthors: null,
    // authors (artist / group / circle names) to highlight; no defaults
    hiddenAuthors: null,
    // authors to hide; no defaults
    marked: null,
    // ticked keys (tag names, tagKeys, authorKeys); null = the highlight lists
    hidden: null,
    // hidden keys, the same way; null = the hide lists
    seenHidden: null,
    // hide list keys when `hidden` was saved: newer ones start hidden
    seenHighlights: null,
    // highlight list keys when `marked` was saved: newer ones start ticked
    languages: []
    // [] = all
  };
  function merge(base, over) {
    const out = { ...base };
    for (const [k, v] of Object.entries(over || {})) {
      if (v && typeof v === "object" && !Array.isArray(v) && base[k] && typeof base[k] === "object") out[k] = merge(base[k], v);
      else if (v !== void 0) out[k] = v;
    }
    return out;
  }
  function fromStored(stored) {
    const from = stored?.version || 1;
    if (from < 4 && stored?.keys) {
      const { highlight, hide, ...keys } = stored.keys;
      stored = { ...stored, keys: { ...keys, ...highlight !== void 0 && { all: highlight }, ...hide !== void 0 && { hideMode: hide } } };
    }
    const data = merge(DEFAULTS, stored || {});
    for (const k of Object.keys(data)) if (!(k in DEFAULTS)) delete data[k];
    for (const k of Object.keys(data.keys)) if (!(k in DEFAULTS.keys)) delete data.keys[k];
    if (from < 2 && data.cardSize === "m") data.cardSize = "auto";
    if (from < 3 && data.readerPreload === 30) data.readerPreload = 20;
    if (from < 4 && data.mode === "hide") data.hideMode = "remove";
    if (from < 5) {
      for (const site2 of Object.values(data.sites || {})) {
        if (site2 && "warningTags" in site2) {
          if (site2.highlightTags === void 0) site2.highlightTags = site2.warningTags;
          delete site2.warningTags;
        }
      }
      if (data.sort === "warn-first") data.sort = "highlight-first";
    }
    if (data.mode !== "only") data.mode = "all";
    if (data.hideMode !== "remove") data.hideMode = "blur";
    data.version = SETTINGS_VERSION;
    return data;
  }
  var NARROW_PX = 700;
  function cardSizeNow(value, width = globalThis.innerWidth || 1024) {
    if (value === "auto") return width < NARROW_PX ? "s" : "m";
    return value || "m";
  }
  var Settings = class extends Emitter {
    constructor() {
      super();
      this.data = this._load();
      gmListen(KEY, (value, remote) => {
        if (!remote) return;
        const before = this.data;
        this.data = fromStored(value);
        for (const k of Object.keys(this.data)) {
          if (JSON.stringify(before[k]) !== JSON.stringify(this.data[k])) this.emit("change", { key: k, value: this.data[k], remote: true });
        }
      });
    }
    _load() {
      return fromStored(gmGet(KEY, {}));
    }
    get(k) {
      return this.data[k];
    }
    // Writes re-read the stored settings first, so a tab never saves a stale copy
    // over changes made in another tab.
    set(k, v) {
      this.data = this._load();
      this.data[k] = v;
      this.save();
      this.emit("change", { key: k, value: v });
    }
    site(id) {
      return merge(SITE_DEFAULTS, this.data.sites[id]);
    }
    setSite(id, k, v) {
      this.data = this._load();
      this.data.sites[id] = { ...this.data.sites[id], [k]: v };
      this.save();
      this.emit("change", { key: `sites.${id}.${k}`, value: v });
    }
    save() {
      gmSet(KEY, this.data);
    }
    reset() {
      this.data = merge(DEFAULTS, {});
      this.save();
      this.emit("change", { key: "*" });
    }
    export() {
      return JSON.stringify(this.data, null, 2);
    }
    import(json) {
      const parsed2 = JSON.parse(json);
      this.data = fromStored(parsed2);
      this.save();
      this.emit("change", { key: "*" });
    }
  };
  var settings = new Settings();

  // src/core/store.js
  function normMode(m) {
    return m === "only" ? "only" : "all";
  }
  function normHideMode(m) {
    return m === "remove" ? "remove" : "blur";
  }
  var FilterState = class extends Emitter {
    // marked: tags to highlight; hidden: tags whose galleries are blurred or
    // removed. Keys as tagKey() gives them, a bare name for plain tags. A key is
    // in one set at most.
    // Author lists (highlightAuthors, hiddenAuthors) tick with authorKey(name).
    constructor({ mode = "all", hideMode = "blur", marked = [], hidden = [], languages = [], highlightTags = [], hiddenTags = [], highlightAuthors = [], hiddenAuthors = [] } = {}) {
      super();
      this.mode = normMode(mode);
      this.hideMode = normHideMode(hideMode);
      this.hidden = new Set(hidden);
      this.marked = new Set([...marked].filter((k) => !this.hidden.has(k)));
      this.languages = new Set(languages);
      this.highlightTags = highlightTags;
      this.hiddenTags = hiddenTags;
      this.highlightAuthors = highlightAuthors;
      this.hiddenAuthors = hiddenAuthors;
      this.rev = 0;
      this._cls = /* @__PURE__ */ new WeakMap();
    }
    /** Every filter change goes through "change" (also code that edits the sets directly). */
    emit(event, data) {
      if (event === "change") this.rev++;
      return super.emit(event, data);
    }
    setMode(mode) {
      mode = normMode(mode);
      if (this.mode === mode) return;
      this.mode = mode;
      this.emit("change", { what: "mode" });
    }
    setHideMode(m) {
      m = normHideMode(m);
      if (this.hideMode === m) return;
      this.hideMode = m;
      this.emit("change", { what: "hideMode" });
    }
    toggleTag(key, on = !this.marked.has(key)) {
      this.setTags([key], on);
    }
    setTags(keys, on) {
      for (const k of keys) {
        if (on) {
          this.marked.add(k);
          this.hidden.delete(k);
        } else this.marked.delete(k);
      }
      this.emit("change", { what: "tags" });
    }
    toggleHidden(key, on = !this.hidden.has(key)) {
      this.setHidden([key], on);
    }
    setHidden(keys, on) {
      for (const k of keys) {
        if (on) {
          this.hidden.add(k);
          this.marked.delete(k);
        } else this.hidden.delete(k);
      }
      this.emit("change", { what: "tags" });
    }
    toggleLanguage(code, on = !this.languages.has(code)) {
      if (on) this.languages.add(code);
      else this.languages.delete(code);
      this.emit("change", { what: "languages" });
    }
    setHighlightTags(list) {
      this.highlightTags = list;
      this.emit("change", { what: "highlights" });
    }
    setHiddenTags(list) {
      this.hiddenTags = list;
      this.emit("change", { what: "hidden" });
    }
    setHighlightAuthors(list) {
      this.highlightAuthors = list;
      this.emit("change", { what: "highlights" });
    }
    setHiddenAuthors(list) {
      this.hiddenAuthors = list;
      this.emit("change", { what: "hidden" });
    }
    /** Is this tag ticked? A bare name also matches plain namespaces (female:x, male:x, ...). */
    isMarked(t) {
      return this._in(this.marked, t);
    }
    _in(set, t) {
      return set.has(tagKey(t)) || PLAIN_NS.has(t.ns) && set.has(t.name) || AUTHOR_NS.has(t.ns) && set.has(authorKey(t.name));
    }
    /** Is this tag hidden? Same matching as isMarked. */
    isHidden(t) {
      return this._in(this.hidden, t);
    }
    /** How an item should look right now (cached until the filter or the item's tags/language change). */
    classify(item) {
      const hit = this._cls.get(item);
      if (hit && hit.rev === this.rev && hit.tags === item.tags && hit.language === item.language) return hit.result;
      const result = this._classify(item);
      this._cls.set(item, { rev: this.rev, tags: item.tags, language: item.language, result });
      return result;
    }
    _classify(item) {
      const tagHits = highlightsOf(item, this.highlightTags);
      const authorHits = authorsOf(item, this.highlightAuthors);
      const highlights = [...tagHits, ...authorHits];
      const hlKeys = new Set(tagHits.map((w) => w.name));
      const hlAuthors = new Set(authorHits.map((w) => w.name));
      const markedTags = (item.tags || []).filter((t) => this.isMarked(t));
      const markedHighlights = [
        ...tagHits.filter((w) => this.marked.has(w.name)),
        ...authorHits.filter((w) => this.marked.has(authorKey(w.name)))
      ];
      const listed = (t) => PLAIN_NS.has(t.ns) && hlKeys.has(t.name) || AUTHOR_NS.has(t.ns) && hlAuthors.has(t.name);
      const markedOther = markedTags.filter((t) => !listed(t));
      const isMarked = markedTags.length > 0;
      const known = item.tags != null;
      const langOk = !this.languages.size || this.languages.has(item.language || "other");
      const hideByName = new Map(this.hiddenTags.map((e) => [e.name, e]));
      const hideAuthorByName = new Map(this.hiddenAuthors.map((e) => [e.name, e]));
      const entryFor = (t) => PLAIN_NS.has(t.ns) && hideByName.get(t.name) || AUTHOR_NS.has(t.ns) && this.hidden.has(authorKey(t.name)) && hideAuthorByName.get(t.name) || { name: t.name, code: "", color: "" };
      const blocked = [
        ...new Map(
          (item.tags || []).filter((t) => this.isHidden(t)).map((t) => entryFor(t)).map((e) => [e.name, e])
        ).values()
      ];
      let visible = langOk;
      if (known && this.mode === "only") visible = visible && isMarked;
      if (blocked.length && this.hideMode === "remove") visible = false;
      return {
        visible,
        known,
        highlighted: isMarked,
        highlights,
        // all highlight tags and authors present (shown as chips even if not ticked)
        markedHighlights,
        picked: markedOther.map((t) => t.name),
        // other ticked tags, shown by name
        blocked
        // hidden tags present: the card is blurred out (or removed, see hideMode)
      };
    }
    toJSON() {
      return { mode: this.mode, hideMode: this.hideMode, marked: [...this.marked], hidden: [...this.hidden], languages: [...this.languages] };
    }
  };
  var AreaStore = class extends Emitter {
    constructor() {
      super();
      this.items = /* @__PURE__ */ new Map();
      this.order = [];
      this.pageFirst = 1;
      this.pageLoaded = 1;
      this.pageMax = 1;
      this.rev = 0;
      this._counts = {};
    }
    emit(event, data) {
      if (event === "add" || event === "update") this.rev++;
      return super.emit(event, data);
    }
    _cached(name, fn) {
      const c = this._counts[name];
      if (c && c.rev === this.rev) return c.value;
      const value = fn();
      this._counts[name] = { rev: this.rev, value };
      return value;
    }
    /** Add items (dedupe by id). Returns the newly added items. */
    add(items) {
      const added = [];
      for (const it of items) {
        if (this.items.has(it.id)) continue;
        this.items.set(it.id, it);
        this.order.push(it.id);
        added.push(it);
      }
      if (added.length) this.emit("add", added);
      return added;
    }
    update(id, patch) {
      const it = this.items.get(id);
      if (!it) return;
      Object.assign(it, patch);
      this.emit("update", it);
    }
    list() {
      return this.order.map((id) => this.items.get(id));
    }
    /** Map tagKey -> { tag, count } over current items. */
    tagCounts() {
      return this._cached("tags", () => this._tagCounts());
    }
    _tagCounts() {
      const counts = /* @__PURE__ */ new Map();
      for (const it of this.items.values()) {
        for (const t of it.tags || []) {
          const k = tagKey(t);
          const c = counts.get(k);
          if (c) c.count++;
          else counts.set(k, { tag: t, key: k, count: 1 });
        }
      }
      return counts;
    }
    languageCounts() {
      return this._cached("languages", () => this._languageCounts());
    }
    _languageCounts() {
      const counts = /* @__PURE__ */ new Map();
      for (const it of this.items.values()) {
        const l = it.language || "other";
        counts.set(l, (counts.get(l) || 0) + 1);
      }
      return counts;
    }
  };

  // src/core/viewstate.js
  var PREFIX = "hqol=";
  var KEY2 = "hqol:view:";
  var here = () => location.pathname + location.search;
  function parse(raw) {
    try {
      const v = JSON.parse(decodeURIComponent(raw));
      return v && typeof v === "object" ? v : null;
    } catch {
      return null;
    }
  }
  function stripHash() {
    const others = location.hash.slice(1).split("&").filter((p) => p && !p.startsWith(PREFIX));
    const url = here() + (others.length ? "#" + others.join("&") : "");
    if (url !== here() + location.hash) history.replaceState(history.state, "", url);
  }
  function load(path) {
    try {
      return parse(sessionStorage.getItem(KEY2 + path) || "null");
    } catch {
      return null;
    }
  }
  function save(path, state) {
    try {
      if (state) sessionStorage.setItem(KEY2 + path, JSON.stringify(state));
      else sessionStorage.removeItem(KEY2 + path);
    } catch {
    }
  }
  function readView({ back = false } = {}) {
    const part = location.hash.slice(1).split("&").find((p) => p.startsWith(PREFIX));
    if (part) {
      const state2 = parse(part.slice(PREFIX.length));
      if (state2) save(here(), state2);
      stripHash();
      if (state2) return state2;
    }
    const state = load(here());
    if (state?.p && !back) {
      delete state.p;
      save(here(), state);
    }
    return state;
  }
  function openedByHistory() {
    try {
      return performance.getEntriesByType("navigation")[0]?.type === "back_forward";
    } catch {
      return false;
    }
  }
  function writeView(state) {
    save(here(), state);
  }
  function linkWithView(state) {
    const url = location.origin + here();
    return state ? `${url}#${PREFIX}${encodeURIComponent(JSON.stringify(state))}` : url;
  }

  // src/view/styles.css
  var styles_default = `/* HQoL view styles. Lives inside a shadow root, so nothing leaks either way. */

:host {
  all: initial;
  display: block;
  --bg: #16171b;
  --bg-2: #1f2127;
  --bg-3: #2a2d35;
  --fg: #e8e9ec;
  --fg-2: #a4a8b3;
  --fg-3: #6f7480;
  --line: #343843;
  --accent: #ec4f6b;
  --accent-2: #ff8aa0;
  --warn: #e5484d;
  --ok: #3fb950;
  --chip: rgba(0, 0, 0, 0.72);
  --scroll: #4a4f5c;
  --radius: 8px;
  /* native controls (scrollbars, color/number inputs) follow the theme */
  color-scheme: dark;
  --card-w: 200px;
  --gap: 12px;
  --font: system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif;
  font-family: var(--font);
  font-size: 13px;
  line-height: 1.35;
  color: var(--fg);
  text-align: left;
  margin: 0 auto 16px;
  max-width: 100%;
}

:host([data-theme="light"]) {
  --bg: #f6f7f9;
  --bg-2: #ffffff;
  --bg-3: #eceef2;
  --fg: #1d2026;
  --fg-2: #4e5462;
  --fg-3: #858b98;
  --line: #d9dce3;
  --chip: rgba(20, 20, 24, 0.78);
  --scroll: #b9bec9;
  color-scheme: light;
}

@media (prefers-color-scheme: light) {
  :host([data-theme="auto"]) {
    --bg: #f6f7f9;
    --bg-2: #ffffff;
    --bg-3: #eceef2;
    --fg: #1d2026;
    --fg-2: #4e5462;
    --fg-3: #858b98;
    --line: #d9dce3;
    --chip: rgba(20, 20, 24, 0.78);
    --scroll: #b9bec9;
    color-scheme: light;
  }
}

/* thin themed scrollbars on everything that scrolls (dialog, tag list, rows) */
* { scrollbar-width: thin; scrollbar-color: var(--scroll) transparent; }

:host([data-size="s"]) { --card-w: 150px; --gap: 8px; }
:host([data-size="m"]) { --card-w: 200px; }
:host([data-size="l"]) { --card-w: 260px; --gap: 16px; }

* { box-sizing: border-box; }
button, input, select, textarea { font: inherit; color: inherit; }
a { color: inherit; }

.area {
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: calc(var(--radius) + 4px);
  padding: 10px 12px 14px;
}

.area-title {
  font-size: 15px;
  font-weight: 700;
  margin: 2px 2px 8px;
  display: flex;
  align-items: center;
  gap: 8px;
}

/* ---------- toolbar ---------- */
/* One row everywhere: the area is a size container, and the @container rules
   below shorten the toolbar as the area narrows. */
.area { container: area / inline-size; }
.toolbar {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 6px 10px;
  min-width: 0;
  padding: 8px;
  margin: -2px -4px 10px;
  background: var(--bg-2);
  border: 1px solid var(--line);
  border-radius: var(--radius);
}

.brand { font-weight: 800; letter-spacing: 0.3px; color: var(--accent); margin-right: 2px; }
.sep { width: 1px; align-self: stretch; background: var(--line); }
.grow { flex: 1; }

.btn {
  appearance: none;
  border: 1px solid var(--line);
  background: var(--bg-3);
  border-radius: 6px;
  padding: 4px 10px;
  cursor: pointer;
  white-space: nowrap;
  line-height: 1.4;
}
.btn:hover:not(:disabled) { border-color: var(--fg-3); }
.btn:disabled { opacity: 0.45; cursor: default; }
.btn.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
.btn.ghost { background: transparent; }
.btn.on { border-color: var(--accent); color: var(--accent-2); }
.btn.icon { padding: 4px 8px; }

.seg { display: inline-flex; border: 1px solid var(--line); border-radius: 6px; overflow: hidden; }
.seg button { border: 0; border-radius: 0; background: var(--bg-3); padding: 4px 10px; cursor: pointer; }
.seg button + button { border-left: 1px solid var(--line); }
.seg button.on { background: var(--accent); color: #fff; }

.num { width: 52px; padding: 3px 6px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); }
label.check { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; user-select: none; color: var(--fg-2); }
label.check input { accent-color: var(--accent); margin: 0; }

.stats { color: var(--fg-2); font-variant-numeric: tabular-nums; white-space: nowrap; }
.stats b { color: var(--fg); font-weight: 600; }
.stats .bad { color: var(--warn); }

.progress { position: relative; width: 90px; height: 6px; border-radius: 3px; background: var(--bg-3); overflow: hidden; }
.progress > i { position: absolute; inset: 0 auto 0 0; background: var(--accent); transition: width 0.2s; }
.progress[hidden] { display: none; }

.toolbar > * { flex-shrink: 0; }
/* Every button has an icon beside its label; narrow toolbars drop the labels. */
.toolbar .ic { display: inline; line-height: 1; }
.toolbar .btn:has(.ic) { gap: 5px; }
.toolbar .tagsbtn .ic { display: inline-flex; }
.toolbar .tagsbtn .ic svg { display: block; }
.toolbar .seg button { display: inline-flex; align-items: center; gap: 4px; }
.toolbar .count { margin-left: 5px; padding: 0 5px; border-radius: 8px; background: var(--accent); color: #fff; font-size: 0.85em; font-weight: 700; }
.toolbar .count[hidden] { display: none; }
.toolbar .sort { position: relative; display: inline-flex; align-items: center; padding: 0; }
.toolbar .btn, .toolbar .seg, .toolbar .num, .toolbar label.check { box-sizing: border-box; height: 30px; }
.toolbar .btn { display: inline-flex; align-items: center; }
.toolbar .sort .ic { line-height: 1; padding-left: 9px; }
.toolbar .sort select { appearance: auto; border: 0; background: transparent; color: inherit; font: inherit; padding: 4px 6px; cursor: pointer; }
.toolbar .sort select option { background: var(--bg-2); color: var(--fg); }
.toolbar .wide { display: contents; }
.toolbar .stats.short, .toolbar .more, .menu .sort-row { display: none; }
.toolbar .stats.short { cursor: default; }
.toolbar .stats.full { flex-shrink: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }

.menu {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 6;
  min-width: 220px;
  padding: 6px;
  background: var(--bg-2);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
}
.menu[hidden] { display: none; }
.menu-head { padding: 4px 8px 8px; border-bottom: 1px solid var(--line); margin-bottom: 4px; }
.menu-head .brand { display: block; }
.menu-head .stats { display: block; margin-top: 4px; white-space: normal; font-weight: 400; }
.menu-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; padding: 8px; border-radius: 6px; color: var(--fg); }
.menu-row.item { appearance: none; border: 0; background: transparent; font: inherit; cursor: pointer; justify-content: flex-start; text-align: left; }
.menu-row.item:hover { background: var(--bg-3); }
.menu-row.item kbd { margin-left: auto; color: var(--fg-3); font: inherit; font-size: 0.85em; }
.menu-row label.check { color: var(--fg); }

/* Medium: short stats; extras go into the ⋯ menu. */
@container area (max-width: 1180px) {
  .toolbar .wide, .toolbar .stats.full { display: none; }
  .toolbar .stats.short, .toolbar .more { display: inline-block; }
}
/* Narrow (phones): icons instead of labels, no brand. */
@container area (max-width: 900px) {
  .toolbar { gap: 5px; padding: 6px; }
  .toolbar > .brand { display: none; }
  .toolbar .seg button { justify-content: center; min-width: 30px; padding: 4px 6px; }
  .toolbar .count { margin-left: 4px; padding: 0 4px; }
  .toolbar .lbl { display: none; }
  .toolbar .btn:has(.ic) { gap: 0; }
  .toolbar .load .ic { font-size: 1.2em; }
  .toolbar .sort .ic { padding: 4px 8px; }
  .toolbar .sort select { position: absolute; inset: 0; width: 100%; opacity: 0; }
  .toolbar .progress { width: 36px; }
  .toolbar .btn { padding: 4px 8px; }
}
/* Very narrow: the stats and the sort live only in the ⋯ menu. */
@container area (max-width: 380px) {
  .toolbar .stats.short, .toolbar .sort { display: none; }
  .menu .sort-row { display: flex; }
}

/* ---------- panel ---------- */
.panel {
  margin: 0 0 12px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--bg-2);
  display: grid;
  gap: 10px;
}
.panel[hidden] { display: none; }
.group-head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; color: var(--fg-2); font-weight: 600; }
.group-head .grow { flex: 1; }
.link { background: none; border: 0; padding: 0; color: var(--accent-2); cursor: pointer; font-size: 12px; }
.tags { display: flex; flex-wrap: wrap; gap: 4px 6px; max-height: 260px; overflow: auto; }
.tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px 2px 6px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--bg-3);
  cursor: pointer;
  user-select: none;
}
.tag input { accent-color: var(--accent); margin: 0; }
.tag .ns { color: var(--fg-3); }
.tag .count { color: var(--fg-3); font-variant-numeric: tabular-nums; }
.tag.on { border-color: var(--accent); }
.tag.hl .name { color: var(--accent-2); font-weight: 600; }
.search { padding: 3px 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); min-width: 180px; }
.tags.picked { overflow: visible; max-height: none; align-items: center; }
.tag.pill { cursor: default; padding-right: 2px; }
.tag.pill .x {
  margin-left: 2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  line-height: 16px;
  font-size: 14px;
  color: var(--fg-2);
  background: none;
  border: 0;
  cursor: pointer;
}
.tag.pill .x:hover { background: var(--bg-3); color: var(--fg); }
/* picked tags: click flips highlight / hide; a hidden one is black and struck through */
.tag.pill[role="button"] { cursor: pointer; }
.tag.pill.hide { background: #000; border-color: #000; color: #fff; }
.tag.pill.hide .name { text-decoration: line-through; }
.tag.pill.hide .ns, .tag.pill.hide .count, .tag.pill.hide .x { color: #bbb; }
.tag.pill.hide .x:hover { background: #333; color: #fff; }
.sug .sug-hide {
  margin-left: 6px;
  padding: 0 6px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: none;
  color: var(--fg-3);
  cursor: pointer;
  align-self: center;
}
.sug .sug-hide:hover { background: #000; border-color: #000; color: #fff; }
.finder { position: relative; }
.sugs {
  position: absolute;
  z-index: 5;
  top: calc(100% + 4px);
  left: 0;
  min-width: 260px;
  max-height: 320px;
  overflow: auto;
  padding: 4px;
  border-radius: var(--radius);
  background: var(--bg-2);
  border: 1px solid var(--line);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
}
.sug { display: flex; gap: 4px; align-items: baseline; padding: 4px 8px; border-radius: 6px; cursor: pointer; white-space: nowrap; }
.sug.sel { background: var(--bg-3); }
.sug .ns { color: var(--fg-3); }
.sug .count { margin-left: auto; padding-left: 12px; color: var(--fg-3); font-size: 11px; }
.sug.none { color: var(--fg-3); cursor: default; }
.muted { color: var(--fg-3); }

/* ---------- grid ---------- */
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(var(--card-w), 1fr));
  gap: var(--gap);
}
.row {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: var(--card-w);
  gap: var(--gap);
  overflow-x: auto;
  padding-bottom: 6px;
  scroll-snap-type: x proximity;
}
.row > .card { scroll-snap-align: start; }

.card {
  position: relative;
  display: flex;
  flex-direction: column;
  text-decoration: none;
  border-radius: var(--radius);
  background: var(--bg-2);
  border: 2px solid transparent;
  overflow: hidden;
  transition: border-color 0.15s, opacity 0.15s, transform 0.15s;
}
.card:hover { transform: translateY(-2px); }
.card.hl { border-color: var(--warn); box-shadow: 0 0 0 1px var(--warn); }
/* hide tags: like a blacklisted gallery on nhentai (faded and blurred, clearer
   on hover), but on the parts of the card, so the hide-tag chip stays sharp */
.card.blocked { background: color-mix(in srgb, var(--bg-2) 10%, transparent); }
.card.blocked .thumb { background: none; }
.card.blocked .thumb > img,
.card.blocked .title,
.card.blocked .ov:not(.tl),
.card.blocked .ov.tl > :not(.hide) { opacity: 0.1; filter: blur(5px); will-change: filter; }
.card.blocked:hover .thumb > img,
.card.blocked:hover .title,
.card.blocked:hover .ov:not(.tl),
.card.blocked:hover .ov.tl > :not(.hide) { opacity: 0.2; filter: blur(0); }
.card.hidden { display: none; }
.card.dim { opacity: 0.35; }

.thumb { position: relative; aspect-ratio: 7 / 10; background: var(--bg-3); overflow: hidden; }
.thumb > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }

.ov { position: absolute; display: flex; gap: 4px; flex-wrap: wrap; pointer-events: none; }
.ov.tl { top: 6px; left: 6px; right: 40px; }
.ov.tr { top: 6px; right: 6px; }
.ov.bl { bottom: 6px; left: 6px; }
.ov.br { bottom: 6px; right: 6px; }

.chip {
  --chip-bg: var(--chip);
  background: var(--chip-bg);
  color: #fff;
  border-radius: 4px;
  padding: 1px 6px;
  font-size: 11px;
  font-weight: 700;
  line-height: 16px;
  white-space: nowrap;
}
.chip.badge { --chip-bg: var(--hl, var(--warn)); color: var(--hl-fg, #fff); }
.chip.badge.off { opacity: 0.55; }
.chip.badge.hide { --chip-bg: var(--hl, #000); }
.chip.badge.plain { --chip-bg: rgba(0, 0, 0, 0.6); }
/* image code: fixed small size, whatever the image is */
.chip.badge.img { padding: 1px 2px; display: inline-flex; align-items: center; }
.chip.badge.img img { height: 16px; width: auto; max-width: 32px; object-fit: contain; display: block; }
.chip.code { --chip-bg: var(--accent); }
.chip.ico { display: inline-flex; align-items: center; gap: 3px; font-size: 12px; line-height: 18px; }
.chip.ico > .ic { flex: none; }
.chip.favs > .ic { color: #ff8fa3; }
/* On the cover (highlight and ticked-tag chips, page count): background at
   70%, text / emoji / image at 90%. Opacity covers both, so the background
   moves to a layer behind at 0.7 / 0.9 of the chip's 0.9. */
.card .ov.tl .chip,
.card .ov.bl .chip { position: relative; z-index: 0; background: none; opacity: 0.9; }
.card .ov.tl .chip::before,
.card .ov.bl .chip::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  background: var(--chip-bg);
  opacity: 0.7778;
}
.card .ov.tl .chip.badge.off { opacity: 0.55; }
.chip.lang { text-transform: uppercase; font-weight: 600; }
.chip.lang.flag {
  background: none;
  padding: 0;
  display: inline-flex;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.8));
}
/* Flags (inline SVG, 4:3): the card badge, and beside a language name. */
svg.flag { display: inline-block; width: 1.333em; height: 1em; vertical-align: -0.125em; border-radius: 2px; flex: none; }
.chip.lang.flag svg.flag { width: 20px; height: 15px; vertical-align: top; }
.tag svg.flag, .tip .meta svg.flag { margin-right: 4px; }
/* Info button: touch screens only (no hover to show the tooltip there). */
.card .info { display: none; }
@media (hover: none) {
  .card .info {
    display: inline-flex; align-items: center; justify-content: center;
    width: 26px; height: 26px; padding: 0; border: 0; border-radius: 50%;
    background: rgba(0, 0, 0, 0.6); color: #fff;
    font: italic 700 15px/1 Georgia, serif;
    pointer-events: auto;
  }
}
.ov.tr { align-items: center; }
.heart { color: #ff4d6d; font-size: 26px; line-height: 1; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7); }

.card .title {
  padding: 6px 8px 8px;
  font-size: 12px;
  line-height: 16px;
  color: var(--fg);
}
.card .title > span {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  height: 32px;
}
:host([data-titles="off"]) .card .title { display: none; }

.state {
  position: absolute;
  inset: auto 0 0 0;
  padding: 3px 6px;
  font-size: 11px;
  color: #fff;
  background: var(--chip);
  display: flex;
  align-items: center;
  gap: 6px;
}
.state[hidden] { display: none; }
.state .retry { pointer-events: auto; background: var(--accent); border: 0; border-radius: 4px; color: #fff; padding: 0 6px; cursor: pointer; }
.spin { width: 10px; height: 10px; border-radius: 50%; border: 2px solid rgba(255, 255, 255, 0.35); border-top-color: #fff; animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.footer { display: flex; justify-content: center; align-items: center; gap: 10px; margin-top: 14px; color: var(--fg-2); }
.sentinel { height: 1px; }
.empty { padding: 30px; text-align: center; color: var(--fg-3); }
.error-box { padding: 10px 12px; border: 1px solid var(--warn); border-radius: var(--radius); color: var(--fg); background: rgba(229, 72, 77, 0.12); margin-bottom: 10px; }

/* ---------- tooltip ---------- */
.tip {
  position: fixed;
  z-index: 2147483000;
  width: 340px;
  max-width: calc(100vw - 16px);
  padding: 10px;
  border-radius: var(--radius);
  background: var(--bg-2);
  border: 1px solid var(--line);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
  pointer-events: none;
  font-size: 12px;
}
.tip[hidden] { display: none; }
.tip.wide { width: 600px; }
.tip .t { font-weight: 700; font-size: 13px; margin-bottom: 6px; }
.tip .cols { display: flex; gap: 10px; align-items: flex-start; }
.tip .side { flex: 1; min-width: 0; }
.tip .meta { color: var(--fg-2); margin-bottom: 6px; }
.tip .preview { flex: 0 0 200px; width: 200px; max-height: 300px; object-fit: contain; object-position: top; border-radius: 6px; background: var(--bg-3); display: block; }
.tip .ns-row { margin-top: 4px; }
.tip .ns-row:first-child { margin-top: 0; }
.tip.landscape .cols { flex-direction: column; }
.tip.landscape .preview { flex: none; width: auto; max-width: 100%; height: auto; max-height: 200px; object-position: left; }
/* Bottom sheet (touch screens): the tooltip's content, full width, scrollable. */
.sheet-back { position: fixed; inset: 0; z-index: 2147482999; background: rgba(0, 0, 0, 0.45); }
.sheet-back[hidden] { display: none; }
.tip.sheet {
  left: 0 !important; right: 0; top: auto !important; bottom: 0;
  width: auto; max-width: none; max-height: 70vh; overflow-y: auto; overscroll-behavior: contain;
  border-radius: 14px 14px 0 0;
  padding: 10px 14px calc(14px + env(safe-area-inset-bottom));
}
.tip.sheet::before { content: ""; display: block; width: 40px; height: 4px; margin: 0 auto 10px; border-radius: 2px; background: var(--fg-3); }
.tip.sheet .cols { flex-direction: row; }
.tip.sheet .preview { flex: 0 0 auto; width: auto; max-width: 40%; max-height: 160px; }
.tip.sheet.landscape .cols { flex-direction: column; }
.tip.sheet.landscape .preview { max-width: 100%; max-height: 160px; }
@media (max-width: 640px) {
  .tip .cols { flex-direction: column; }
  .tip .preview { width: 100%; flex-basis: auto; }
}
.tip .ns-name { color: var(--fg-3); text-transform: capitalize; margin-right: 4px; }
.tip .tg { display: inline-block; margin: 1px 3px 1px 0; padding: 0 5px; border-radius: 4px; background: var(--bg-3); }
.tip .tg.hl { background: var(--hl, var(--warn)); color: var(--hl-fg, #fff); font-weight: 700; }
.tag .chip.badge { margin-right: 2px; }
.tip .tg.mark { outline: 1px solid var(--accent); }
.tip .tg.hide, .tip .tg.mark.hide { background: var(--hl, #000); color: var(--hl-fg, #fff); font-weight: 700; text-decoration: line-through; }

/* ---------- dialog ---------- */
.dialog-back {
  position: fixed;
  inset: 0;
  z-index: 2147483001;
  background: rgba(0, 0, 0, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
}
.dialog {
  /* 640px on small screens, growing with the window (60vw) up to 960px */
  width: min(calc(100vw - 24px), max(640px, min(960px, 60vw)));
  max-height: calc(100vh - 40px);
  overflow: auto;
  background: var(--bg-2);
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 16px 18px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
}
.dialog h2 { font-size: 16px; margin: 0 0 12px; }
.dialog h3 { font-size: 13px; margin: 16px 0 6px; color: var(--fg-2); text-transform: uppercase; letter-spacing: 0.5px; }
.field { display: grid; grid-template-columns: 180px 1fr; gap: 8px; align-items: center; margin: 6px 0; }
.field select, .field input[type="number"], .field input[type="text"], .dialog textarea {
  padding: 4px 8px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--bg);
}
.dialog textarea { width: 100%; min-height: 90px; font-family: ui-monospace, monospace; font-size: 12px; }
.dialog .actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; margin-top: 16px; }
.hint { color: var(--fg-3); font-size: 12px; }
kbd { border: 1px solid var(--line); border-bottom-width: 2px; border-radius: 4px; padding: 0 5px; font-family: var(--font); font-size: 11px; background: var(--bg-3); }

/* ---------- toast ---------- */
.toast {
  position: fixed;
  left: 50%;
  bottom: 24px;
  transform: translateX(-50%);
  z-index: 2147483002;
  background: var(--bg-2);
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 8px 14px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
}
.toast.bad { border-color: var(--warn); }

/* ---------- highlight tag editor ---------- */
/* one grid for all rows, so columns line up; rows are display: contents */
.hl-rows { display: grid; grid-template-columns: 28px minmax(0, 1fr) minmax(0, 1fr) minmax(44px, max-content) 64px 24px; gap: 4px 6px; align-items: center; }
.hl-row { display: contents; }
.hl-rows > .hint { grid-column: 1 / -1; }
.hl-row.head { color: var(--fg-3); font-size: 11px; text-transform: uppercase; letter-spacing: 0.4px; }
.hl-row input[type="text"] { width: 100%; min-width: 0; padding: 3px 6px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); }
.hl-row input.bad { border-color: var(--warn); }
.hl-row.disabled input[type="text"] { opacity: 0.55; }
.hl-row input[type="color"] { width: 32px; height: 24px; padding: 0; border: 1px solid var(--line); border-radius: 4px; background: none; cursor: pointer; }
.hl-color { display: flex; align-items: center; gap: 2px; }
.hl-preview { display: flex; justify-content: flex-start; }
.hl-row .x { font-size: 16px; }

/* ---------- reader ---------- */
:host([data-kind="reader"]) { margin: 0; height: 100%; }
.reader { position: absolute; inset: 0; background: #0e0f12; color: var(--fg); overflow: hidden; }
.reader { user-select: none; }

.r-stage { position: absolute; inset: 0; overflow: auto; overscroll-behavior: contain; outline: none; }
.r-page { min-width: 100%; min-height: 100%; display: flex; position: relative; }
.r-page > img { display: block; margin: auto; }
.reader[data-fit="height"] .r-page > img { max-width: 100%; max-height: 100vh; max-height: 100dvh; }
.reader[data-fit="width"] .r-page > img { width: 100%; height: auto; }
.reader[data-fit="original"] .r-page > img { max-width: none; max-height: none; }
.r-page[data-status="loading"] > img { min-width: 40px; min-height: 40px; }

.r-strip { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 0; }
.r-slot { position: relative; background: #17181c; width: 100%; max-width: 100%; }
.reader[data-fit="height"] .r-slot { width: auto; height: 100vh; height: 100dvh; }
.reader[data-fit="original"] .r-slot { width: var(--w, 100%); max-width: none; }
.r-slot > img { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.r-num-label { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); color: var(--fg-3); font-size: 28px; font-weight: 700; }
.r-slot[data-status="ok"] .r-num-label { display: none; }

.r-wait { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); padding: 8px 14px; border-radius: 20px; background: var(--chip); color: #fff; pointer-events: none; }
.r-fail { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); display: grid; gap: 8px; justify-items: center; padding: 14px 18px; border-radius: var(--radius); background: var(--bg-2); border: 1px solid var(--warn); }

/* bars: over the page, hidden after a while without input */
.r-bar {
  position: absolute; left: 0; right: 0; z-index: 2;
  display: flex; align-items: center; gap: 8px; padding: 8px 10px;
  background: color-mix(in srgb, var(--bg-2) 92%, transparent);
  border-color: var(--line); border-style: solid; border-width: 0;
  transition: transform 0.2s, opacity 0.2s;
}
.r-bar .btn { height: 30px; display: inline-flex; align-items: center; text-decoration: none; }
.r-top { top: 0; border-bottom-width: 1px; }
.r-bottom { bottom: 0; border-top-width: 1px; }
.reader.idle .r-top { transform: translateY(-100%); opacity: 0; pointer-events: none; }
.reader.idle .r-bottom { transform: translateY(100%); opacity: 0; pointer-events: none; }
.reader.still { cursor: none; }

.r-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.r-pos { display: inline-flex; align-items: center; gap: 2px; white-space: nowrap; }
.r-num { width: 64px; height: 30px; text-align: right; }
.r-top .btn.icon:last-child { font-size: 17px; line-height: 1; }
.r-heart { font-size: 18px; line-height: 1; min-width: 36px; justify-content: center; }
.r-heart.on { color: var(--accent); border-color: var(--accent); }
.r-heart.busy { opacity: 0.6; cursor: progress; }

.r-nav { flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; }
.r-slide { flex: 1; min-width: 60px; display: grid; gap: 3px; }
.r-slider { width: 100%; margin: 0; accent-color: var(--accent); }
/* preload status: one cell per page under the slider */
.r-track { display: flex; height: 4px; gap: 1px; border-radius: 2px; overflow: hidden; background: var(--bg-3); }
.r-track > i { flex: 1; min-width: 0; background: transparent; }
.r-track > i.ok { background: var(--ok); }
.r-track > i.load { background: color-mix(in srgb, var(--ok) 45%, transparent); }
.r-track > i.err { background: var(--warn); }
.r-chip { flex-shrink: 0; padding: 2px 8px; border-radius: 10px; background: var(--bg-3); color: var(--fg-2); font-variant-numeric: tabular-nums; white-space: nowrap; }
.r-chip.done { color: var(--ok); }
.r-chip.bad { color: var(--warn); }
.r-opts { display: flex; gap: 6px; flex-shrink: 0; }

/* stays when the bars hide: how far ahead pages are loaded */
.r-edge { position: absolute; left: 0; right: 0; bottom: 0; height: 2px; z-index: 1; pointer-events: none; background: transparent; }
.r-edge::before { content: ""; position: absolute; inset: 0 auto 0 0; width: var(--p, 0%); background: var(--ok); opacity: 0.55; transition: width 0.2s; }
.r-edge.done::before { opacity: 0.25; }
.reader[data-dir="rtl"] .r-edge::before { inset: 0 0 0 auto; }

/* the bars' numbers in the corners, only while the bars are hidden */
.r-mini {
  position: absolute; right: 10px; z-index: 1; padding: 1px 8px; border-radius: 10px;
  background: rgba(0, 0, 0, 0.55); color: #fff; font-size: 12px; line-height: 18px;
  font-variant-numeric: tabular-nums; white-space: nowrap;
  pointer-events: none; opacity: 0; transition: opacity 0.2s;
}
.r-mini-top { top: 8px; }
.r-mini-bottom { bottom: 8px; }
.r-mini.done { color: var(--ok); }
.r-mini.bad { color: var(--warn); }
.reader.idle .r-mini { opacity: 0.8; }

/* page grid */
.r-grid { position: absolute; inset: 0; z-index: 3; background: rgba(0, 0, 0, 0.82); overflow: auto; padding: 56px 16px 24px; }
.r-grid[hidden] { display: none; }
.r-grid-in { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 10px; max-width: 1400px; margin: 0 auto; }
.r-thumb { position: relative; display: block; aspect-ratio: 1 / 1.414; border-radius: 6px; overflow: hidden; background: var(--bg-3); border: 2px solid transparent; text-decoration: none; }
.r-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.r-thumb span { position: absolute; left: 4px; bottom: 4px; padding: 0 6px; border-radius: 8px; background: var(--chip); color: #fff; font-size: 12px; }
.r-thumb.ok span { box-shadow: inset 0 -2px 0 var(--ok); }
.r-thumb.cur { border-color: var(--accent); }

/* phones: icons only, one row each */
@media (max-width: 700px) {
  .r-bar { gap: 5px; padding: 6px; }
  .r-top .btn:first-child { font-size: 0; padding: 4px 10px; }
  .r-top .btn:first-child::before { content: "←"; font-size: 14px; }
  .r-bottom { flex-wrap: wrap; }
  .r-nav { flex-basis: 100%; }
  .r-opts { flex: 1; justify-content: flex-end; }
  .r-num { width: 52px; }
}

/* reading progress */
.chip.read { --chip-bg: color-mix(in srgb, var(--accent) 80%, transparent); }
.chip.read.done { --chip-bg: color-mix(in srgb, var(--ok) 75%, transparent); }
.r-resume { position: absolute; left: 50%; bottom: 84px; transform: translateX(-50%); z-index: 4; display: flex; gap: 6px; padding: 6px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--line); box-shadow: 0 6px 24px rgba(0, 0, 0, 0.5); }
.r-resume .btn { height: 32px; }
`;

  // src/view/root.js
  var PAGE_CSS = `
[data-hqol-hidden] { display: none !important; }
[data-hqol-wide] { max-width: none !important; }
hqol-root { display: block; }
/* The HQoL reader covers the window; the site's page under it is hidden. */
html[data-hqol-reader] { overflow: hidden !important; }
html[data-hqol-reader] > body { display: none !important; }
`;
  var pageStyle = null;
  function ensurePageStyle() {
    if (pageStyle?.isConnected) return;
    pageStyle = document.createElement("style");
    pageStyle.dataset.hqol = "page";
    pageStyle.textContent = PAGE_CSS;
    (document.head || document.documentElement).append(pageStyle);
  }
  function createRoot(kind = "area") {
    const host = document.createElement("hqol-root");
    host.dataset.kind = kind;
    const shadow = host.attachShadow({ mode: "open" });
    shadow.append(h("style", { text: styles_default }));
    const body = h("div", { class: "body" });
    shadow.append(body);
    applyTheme(host);
    return { host, shadow, body };
  }
  function applyTheme(host) {
    host.setAttribute("data-theme", settings.get("theme"));
    host.setAttribute("data-size", cardSizeNow(settings.get("cardSize")));
    host.setAttribute("data-titles", settings.get("showTitle") ? "on" : "off");
  }

  // src/view/toast.js
  var root = null;
  function toast(message, { bad = false, ms = 3500 } = {}) {
    if (!root || !root.host.isConnected) {
      root = createRoot("toast");
      root.host.style.cssText = "position:fixed;inset:auto 0 0 0;height:0;z-index:2147483002;";
      document.documentElement.append(root.host);
    }
    const el = h("div", { class: ["toast", bad && "bad"], text: message });
    root.body.append(el);
    setTimeout(() => el.remove(), ms);
  }

  // src/view/badge.js
  function highlightBadge(w, { off = false, hide = false } = {}) {
    const img = isImageCode(w.code);
    const plain = !w.color && (img || /\p{Extended_Pictographic}/u.test(w.code));
    const el = h("span", { class: ["chip", "badge", hide && "hide", img && "img", plain && "plain", off && "off"], title: hide ? `${w.name} (hide tag)` : w.name });
    if (w.color) {
      el.style.setProperty("--hl", w.color);
      el.style.setProperty("--hl-fg", textOn(w.color));
    }
    if (img) {
      el.append(
        h("img", {
          src: w.code,
          alt: w.name,
          referrerPolicy: "no-referrer",
          loading: "lazy",
          // A broken URL falls back to the tag name.
          onerror: (e) => e.target.replaceWith(w.name)
        })
      );
    } else el.textContent = shownAs(w);
    return el;
  }

  // src/view/highlighteditor.js
  var KINDS = {
    highlightTags: { hide: false, noun: "tag", word: "highlight", defaults: (site2) => site2.highlightTags, keyOf: (n) => n, setList: "setHighlightTags" },
    hiddenTags: { hide: true, noun: "tag", word: "hide", defaults: (site2) => siteHidden(site2), keyOf: (n) => n, setList: "setHiddenTags" },
    highlightAuthors: { hide: false, noun: "author", word: "highlight", defaults: () => [], keyOf: authorKey, setList: "setHighlightAuthors" },
    hiddenAuthors: { hide: true, noun: "author", word: "hide", defaults: () => [], keyOf: authorKey, setList: "setHiddenAuthors" }
  };
  function highlightEditor({ site: site2, ctx, kind = "highlightTags" }) {
    const K = KINDS[kind];
    const { hide, noun, word, keyOf } = K;
    const DEFAULT_COLOR = hide ? "#000000" : "#e5484d";
    const key = kind;
    const defaults = () => K.defaults(site2);
    const stored = () => settings.site(site2.id)[key];
    let rows = cleanList(stored() || defaults()).map((e) => ({ ...e }));
    const apply = (list) => {
      const f = ctx.filter;
      if (!f) return;
      const before = new Set(f[key].map((e) => keyOf(e.name)));
      const active = activeList(list);
      const now = new Set(active.map((e) => keyOf(e.name)));
      f[K.setList](active);
      const set = (names, on) => hide ? f.setHidden(names, on) : f.setTags(names, on);
      const added = [...now].filter((n) => !before.has(n));
      const gone = [...before].filter((n) => !now.has(n));
      if (gone.length) set(gone, false);
      if (added.length) set(added, true);
    };
    const save2 = () => {
      const list = cleanList(rows);
      settings.setSite(site2.id, key, list);
      apply(list);
    };
    const body = h("div", { class: "hl-rows" });
    const render = () => {
      clear(body);
      const names = /* @__PURE__ */ new Map();
      for (const r of rows) {
        const n = cleanEntry(r)?.name;
        if (n) names.set(n, (names.get(n) || 0) + 1);
      }
      body.append(
        h(
          "div",
          { class: "hl-row head" },
          h("span", { title: "In use", text: "On" }),
          h("span", { text: noun === "author" ? "Author name" : "Tag name" }),
          h("span", { text: "Shown as" }),
          h("span"),
          h("span", { text: "Color" }),
          h("span")
        ),
        ...rows.map((r, i) => row(r, i, names))
      );
      if (!rows.length) body.append(h("div", { class: "hint", text: `No ${word} ${noun}s. Add one below.` }));
    };
    const row = (r, i, names) => {
      const preview = h("span", { class: "hl-preview" });
      const showPreview = () => {
        const e = cleanEntry(r);
        clear(preview).append(e ? highlightBadge(e, { off: !r.enabled, hide }) : "");
      };
      showPreview();
      const name = cleanEntry(r)?.name;
      const dup = name && names.get(name) > 1;
      const colorIn = h("input", {
        type: "color",
        value: r.color || DEFAULT_COLOR,
        title: "Chip color",
        oninput: (e) => {
          r.color = e.target.value;
          showPreview();
        },
        onchange: () => {
          save2();
          render();
        }
      });
      return h(
        "div",
        { class: ["hl-row", !r.enabled && "disabled"] },
        h("input", {
          type: "checkbox",
          checked: r.enabled,
          title: "Use this tag (off = keep it in the list but don't show it)",
          onchange: (e) => {
            r.enabled = e.target.checked;
            save2();
            render();
          }
        }),
        h("input", {
          type: "text",
          value: r.name,
          placeholder: `${noun} name`,
          class: [(!name || dup) && "bad"],
          title: dup ? "Listed twice: only the first one is used" : !name ? "Needs a tag name" : "",
          oninput: (e) => {
            r.name = e.target.value;
            showPreview();
          },
          onchange: () => {
            save2();
            render();
          }
        }),
        h("input", {
          type: "text",
          value: r.code,
          placeholder: "(tag name)",
          title: "Text or emoji (up to 32 characters), or an image URL. Empty = the tag name",
          oninput: (e) => {
            r.code = e.target.value;
            showPreview();
          },
          onchange: () => {
            save2();
            render();
          }
        }),
        preview,
        h(
          "span",
          { class: "hl-color" },
          colorIn,
          r.color ? h("button", {
            class: "link",
            text: "↺",
            title: "Default color",
            onclick: () => {
              r.color = "";
              save2();
              render();
            }
          }) : null
        ),
        h("button", {
          class: "link x",
          text: "×",
          title: "Remove",
          onclick: () => {
            rows.splice(i, 1);
            save2();
            render();
          }
        })
      );
    };
    const importFile = h("input", {
      type: "file",
      accept: "application/json,.json",
      hidden: true,
      onchange: async (e) => {
        const f = e.target.files[0];
        e.target.value = "";
        if (!f) return;
        try {
          rows = importList(await f.text()).map((x) => ({ ...x }));
          save2();
          render();
          toast(`Imported ${rows.length} ${word} ${noun}s`);
        } catch (err) {
          toast(`Import failed: ${err.message}`, { bad: true });
        }
      }
    });
    render();
    return h(
      "div",
      { class: "hl-editor" },
      body,
      h(
        "div",
        { class: "actions", style: { justifyContent: "flex-start", marginTop: "6px" } },
        h("button", {
          class: "btn",
          text: "+ Add",
          onclick: () => {
            rows.push({ name: "", code: "", color: "", enabled: true });
            render();
            body.querySelector(".hl-row:last-child input[type=text]")?.focus();
          }
        }),
        h("button", {
          class: "btn",
          text: "Export",
          onclick: () => {
            const blob = new Blob([exportList(site2.id, rows, `${word}-${noun}s`)], { type: "application/json" });
            const a = h("a", { href: URL.createObjectURL(blob), download: `hqol-${word}-${noun}s-${site2.id}.json` });
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1e3);
          }
        }),
        h("button", { class: "btn", text: "Import", onclick: () => importFile.click() }),
        importFile,
        h("button", {
          class: "btn ghost",
          text: defaults().length ? "Reset to defaults" : "Clear all",
          onclick: () => {
            settings.setSite(site2.id, key, null);
            rows = cleanList(defaults()).map((e) => ({ ...e }));
            apply(defaults());
            render();
          }
        })
      )
    );
  }

  // src/view/settings.js
  var SHORTCUTS = [
    ["all", "Mode: all (highlight ticked tags)"],
    ["only", "Mode: only galleries with highlighted tags"],
    ["hideMode", "Hidden galleries: blur / remove"],
    ["panel", "Open or close the tag panel"],
    ["authors", "Open or close the author panel"],
    ["load", "Load the next page"],
    ["prev", "Previous page"],
    ["next", "Next page"],
    ["view", "Switch between HQoL and the site's view"],
    ["settings", "Settings"],
    ["readerMode", "Reader: single page / strip"],
    ["readerFit", "Reader: change fit"],
    ["readerGrid", "Reader: page grid"],
    ["readerBack", "Reader: back to the gallery"]
  ];
  var KEY_NAMES = { ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", " ": "Space" };
  function keyInput(action) {
    const keys = () => settings.get("keys");
    const show = (k) => k ? KEY_NAMES[k] || k : "—";
    const el = h("input", {
      type: "text",
      readonly: true,
      value: show(keys()[action]),
      title: "Click, then press a key (Backspace clears)",
      style: { width: "90px", textAlign: "center", cursor: "pointer" },
      onkeydown: (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Tab" || e.key === "Escape") return;
        const k = e.key === "Backspace" || e.key === "Delete" ? "" : e.key;
        settings.set("keys", { ...keys(), [action]: k });
        el.value = show(k);
      }
    });
    return el;
  }
  function openSettings({ site: site2, ctx, onClose }) {
    const root2 = createRoot("dialog");
    document.documentElement.append(root2.host);
    const close = () => {
      root2.host.remove();
      document.removeEventListener("keydown", onKey, true);
      onClose?.();
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    document.addEventListener("keydown", onKey, true);
    const s = settings.data;
    const select = (key, options) => h(
      "select",
      { onchange: (e) => settings.set(key, e.target.value) },
      options.map(([v, label]) => h("option", { value: v, text: label, selected: s[key] === v }))
    );
    const check = (key) => h("input", { type: "checkbox", checked: !!s[key], onchange: (e) => settings.set(key, e.target.checked) });
    const number = (key, min, max, step = 1) => h("input", {
      type: "number",
      min: String(min),
      max: String(max),
      step: String(step),
      value: String(s[key]),
      onchange: (e) => settings.set(key, Math.min(max, Math.max(min, Number(e.target.value) || 0)))
    });
    const field = (label, control, hint) => h("div", { class: "field" }, h("label", { text: label }), h("div", null, control, hint ? h("div", { class: "hint", text: hint }) : null));
    const cacheStats = h("span", { class: "hint", text: "…" });
    const showStats = () => ctx.galleries?.stats().then(({ count, bytes }) => {
      const mb = bytes / 1048576;
      cacheStats.textContent = `${count.toLocaleString()} galleries on ${site2.name} (~${mb < 0.1 ? "<0.1" : mb.toFixed(1)} MB)`;
    }).catch(() => cacheStats.textContent = "unavailable");
    showStats();
    const importFile = h("input", {
      type: "file",
      accept: "application/json",
      hidden: true,
      onchange: async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        try {
          settings.import(await f.text());
          toast("Settings imported");
          close();
        } catch (err) {
          toast(`Import failed: ${err.message}`, { bad: true });
        }
      }
    });
    const dialog = h(
      "div",
      { class: "dialog", role: "dialog", "aria-label": "HQoL settings" },
      h("h2", { text: "HQoL settings" }),
      h("h3", { text: "View" }),
      field("Use the HQoL view", check("enabled"), "Off = the site's own list, with no HQoL changes."),
      field("Card size", select("cardSize", [["auto", "Auto (small on narrow screens)"], ["s", "Small"], ["m", "Medium"], ["l", "Large"]])),
      field("Theme", select("theme", [["auto", "Follow system"], ["dark", "Dark"], ["light", "Light"]])),
      field("Show titles", check("showTitle")),
      field("Large preview on hover", check("hoverPreview")),
      field("Hover delay (ms)", number("hoverDelay", 0, 3e3, 50)),
      field("Infinite scroll", check("infiniteScroll"), "Load the next page by itself when you scroll near the end of the list, instead of pressing Load more."),
      h("h3", { text: "Reader" }),
      field("Mode", select("readerMode", [["single", "Single page"], ["strip", "Strip (scroll)"]])),
      field("Fit", select("readerFit", [["auto", "Auto (height, or width in strip)"], ["width", "Width"], ["height", "Height"], ["original", "Original size"]])),
      field("Direction", select("readerDir", [["auto", "As the site says"], ["ltr", "Left to right"], ["rtl", "Right to left"]])),
      field("Pages to load ahead", number("readerPreload", 0, 200)),
      field(
        "Remember the last page read",
        h(
          "span",
          null,
          check("readerRemember"),
          " ",
          h("button", {
            class: "btn",
            text: "Forget reading progress",
            onclick: async () => {
              if (!confirm(`Forget the last page read of every gallery on ${site2.name}?`)) return;
              await ctx.reading?.clear();
              toast("Reading progress cleared");
            }
          })
        ),
        'Offers to continue where you stopped, and shows "12/42" on the cards.'
      ),
      h("h3", { text: "Filtering" }),
      field("Default mode", select("mode", [["all", "All (highlight ticked tags)"], ["only", "Only galleries with highlighted tags"]])),
      field("Galleries with a hidden tag", select("hideMode", [["blur", "Blur (hover to see)"], ["remove", "Remove"]])),
      h("h3", { text: `Highlight tags (${site2.name})` }),
      h("div", {
        class: "hint",
        text: 'Shown as chips on cards and ticked by default. "Shown as" can be text, an emoji or an image URL (shown small); empty shows the tag name. Changes save at once.'
      }),
      highlightEditor({ site: site2, ctx }),
      h("h3", { text: `Hide tags (${site2.name})` }),
      h("div", {
        class: "hint",
        text: "Galleries with one of these tags are blurred out (hover to see them) or removed, with a black chip on the card. Ticked by default; tick or untick them in the tag panel. Same fields as highlight tags."
      }),
      highlightEditor({ site: site2, ctx, kind: "hiddenTags" }),
      h("h3", { text: `Highlight authors (${site2.name})` }),
      h("div", {
        class: "hint",
        text: "Artists, groups and circles, by name: one entry matches all three. Highlighted like highlight tags, with a chip on the card. Empty by default."
      }),
      highlightEditor({ site: site2, ctx, kind: "highlightAuthors" }),
      h("h3", { text: `Hide authors (${site2.name})` }),
      h("div", {
        class: "hint",
        text: "Galleries by these artists, groups or circles are blurred out or removed, like hide tags. Empty by default."
      }),
      highlightEditor({ site: site2, ctx, kind: "hiddenAuthors" }),
      h("h3", { text: "Network & cache" }),
      field("Forget galleries not seen for (days)", number("galleryDays", 1, 365)),
      field("Max galleries per site", number("galleryMax", 500, 2e5, 500), "Least recently seen are removed first."),
      field("Stored", cacheStats),
      field("Extra delay between requests (ms)", number("queueDelay", 0, 5e3, 50), "Raise this if the site starts refusing requests."),
      field("Keyboard shortcuts", check("shortcuts")),
      field("Debug logging", check("debug")),
      h("h3", { text: "Shortcuts" }),
      h("div", { class: "hint", text: "Click a box and press the key to use. Backspace removes it." }),
      SHORTCUTS.map(([action, label]) => field(label, keyInput(action))),
      h(
        "div",
        { class: "actions" },
        h("button", {
          class: "btn",
          text: "Clear cache",
          onclick: async () => {
            ctx.cache?.clearAll();
            await ctx.galleries?.clear();
            toast("Cache cleared");
            showStats();
          }
        }),
        h("button", {
          class: "btn",
          text: "Export",
          onclick: () => {
            const blob = new Blob([settings.export()], { type: "application/json" });
            const a = h("a", { href: URL.createObjectURL(blob), download: "hqol-settings.json" });
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1e3);
          }
        }),
        h("button", { class: "btn", text: "Import", onclick: () => importFile.click() }),
        importFile,
        h("button", {
          class: "btn",
          text: "Reset all",
          onclick: () => {
            if (confirm("Reset all HQoL settings?")) {
              settings.reset();
              close();
            }
          }
        }),
        h("span", { class: "grow" }),
        h("button", { class: "btn primary", text: "Close", onclick: close })
      )
    );
    const back = h("div", { class: "dialog-back", onclick: (e) => e.target === back && close() }, dialog);
    root2.body.append(back);
    return close;
  }

  // src/view/flag-svgs.js
  /*! Country flags from flag-icons (https://github.com/lipis/flag-icons),
   *  MIT License, Copyright (c) 2013 Panayiotis Lipiridis. */
  var FLAG_SVGS = {
    gb: '<svg viewBox="0 0 640 480"><path fill="#012169" d="M0 0h640v480H0z"/><path fill="#fff" d="M0 0h80l560 420v60h-80L0 60Zm560 0h80v60L80 480H0v-60Z"/><path fill="#c8102e" d="M373.3 240 640 440v40L320 240ZM320 280 53.3 480H0l320-240ZM0 0l320 240h-53.3L0 40Zm586.7 0H640L320 240v-40Z"/><path fill="#fff" d="M240 0v480h160V0zM0 160v160h640V160z"/><path fill="#c8102e" d="M272 0v480h96V0zM0 192v96h640v-96z"/></svg>',
    jp: '<svg viewBox="0 0 640 480"><defs><clipPath id="jp-a"><path fill-opacity=".7" d="M-88 32h640v480H-88z"/></clipPath></defs><g fill-rule="evenodd" stroke-width="1pt" clip-path="url(#jp-a)" transform="translate(88 -32)"><path fill="#fff" d="M-128 32h720v480h-720z"/><circle cx="523.1" cy="344.1" r="194.9" fill="#bc002d" transform="translate(-168.4 8.6)scale(.76554)"/></g></svg>',
    cn: '<svg viewBox="0 0 640 480"><defs><path id="cn-a" fill="#ff0" d="M-.6.8 0-1 .6.8-1-.3h2z"/></defs><path fill="#ee1c25" d="M0 0h640v480H0z"/><use href="#cn-a" width="30" height="20" transform="matrix(71.9991 0 0 72 120 120)"/><use href="#cn-a" width="30" height="20" transform="rotate(239 133.7 -44)scale(23.99992 23.99978)"/><use href="#cn-a" width="30" height="20" transform="rotate(-98.1 185.6 -77)scale(24 23.9997)"/><use href="#cn-a" width="30" height="20" transform="rotate(-74 255.4 -107)scale(23.99998 23.99972)"/><use href="#cn-a" width="30" height="20" transform="rotate(-51.3 344.8 -141.8)scale(23.99989 23.99982)"/></svg>',
    kr: '<svg viewBox="0 0 640 480"><defs><clipPath id="kr-a"><path fill-opacity=".7" d="M-95.8-.4h682.7v512H-95.8z"/></clipPath></defs><g fill-rule="evenodd" clip-path="url(#kr-a)" transform="translate(89.8 .4)scale(.9375)"><path fill="#fff" d="M-95.8-.4H587v512H-95.8Z"/><g transform="rotate(-56.3 361.6 -101.3)scale(10.66667)"><g id="kr-c"><path id="kr-b" fill="#000001" d="M-6-26H6v2H-6Zm0 3H6v2H-6Zm0 3H6v2H-6Z"/><use href="#kr-b" width="100%" height="100%" y="44"/></g><path stroke="#fff" d="M0 17v10"/><path fill="#cd2e3a" d="M0-12a12 12 0 0 1 0 24Z"/><path fill="#0047a0" d="M0-12a12 12 0 0 0 0 24A6 6 0 0 0 0 0Z"/><circle cy="-6" r="6" fill="#cd2e3a"/></g><g transform="rotate(236.3 191.2 62.2)scale(10.66667)"><use href="#kr-c" width="100%" height="100%"/><path stroke="#fff" d="M0-23.5v3M0 17v3.5m0 3v3"/></g></g></svg>',
    fr: '<svg viewBox="0 0 640 480"><path fill="#002654" d="M0 0h213.3v480H0z"/><path fill="#fff" d="M213.3 0h213.4v480H213.3z"/><path fill="#ce1126" d="M426.7 0H640v480H426.7z"/></svg>',
    de: '<svg viewBox="0 0 640 480"><path fill="#ffce00" d="M0 320h640v160H0z"/><path fill="#000001" d="M0 0h640v160H0z"/><path fill="#dd0000" d="M0 160h640v160H0z"/></svg>',
    ru: '<svg viewBox="0 0 640 480"><path fill="#fff" d="M0 0h640v160H0z"/><path fill="#0039a6" d="M0 160h640v160H0z"/><path fill="#d52b1e" d="M0 320h640v160H0z"/></svg>',
    vn: '<svg viewBox="0 0 640 480"><defs><clipPath id="vn-a"><path fill-opacity=".7" d="M-85.3 0h682.6v512H-85.3z"/></clipPath></defs><g fill-rule="evenodd" clip-path="url(#vn-a)" transform="translate(80)scale(.9375)"><path fill="#da251d" d="M-128 0h768v512h-768z"/><path fill="#ff0" d="M349.6 381 260 314.3l-89 67.3L204 272l-89-67.7 110.1-1 34.2-109.4L294 203l110.1.1-88.5 68.4 33.9 109.6z"/></g></svg>',
    th: '<svg viewBox="0 0 640 480"><g fill-rule="evenodd"><path fill="#f4f5f8" d="M0 0h640v480H0z"/><path fill="#2d2a4a" d="M0 162.5h640v160H0z"/><path fill="#a51931" d="M0 0h640v82.5H0zm0 400h640v80H0z"/></g></svg>',
    id: '<svg viewBox="0 0 640 480"><path fill="#e70011" d="M0 0h640v240H0Z"/><path fill="#fff" d="M0 240h640v240H0Z"/></svg>',
    es: '<svg viewBox="0 0 640 480"><path fill="#aa151b" d="M0 0h640v480H0z"/><path fill="#f1bf00" d="M0 120h640v240H0z"/></svg>',
    br: '<svg viewBox="0 0 640 480"><path fill="#229e45" d="M0 0h640v480H0z"/><path fill="#f8e509" d="m320 48 272 192-272 192L48 240z"/><circle cx="320" cy="240" r="105" fill="#2b49a3"/><path fill="#fff" d="M218 214a106 106 0 0 1 203 45 230 230 0 0 0-203-45z"/></svg>'
  };

  // src/view/flags.js
  var parsed = /* @__PURE__ */ new Map();
  var seq = 0;
  function flagSvg(lang) {
    const cc = LANG_COUNTRY[lang]?.toLowerCase();
    const src = cc && FLAG_SVGS[cc];
    if (!src) return null;
    let tpl = parsed.get(cc);
    if (!tpl) {
      const doc = new DOMParser().parseFromString(src.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"'), "image/svg+xml");
      tpl = doc.documentElement;
      if (tpl.nodeName !== "svg") return null;
      parsed.set(cc, tpl);
    }
    const svg2 = document.importNode(tpl, true);
    const n = ++seq;
    for (const el of svg2.querySelectorAll("[id]")) el.id = `${el.id}-${n}`;
    for (const el of svg2.querySelectorAll("[clip-path], [href]")) {
      for (const a of ["clip-path", "href"]) {
        const v = el.getAttribute(a);
        if (v) el.setAttribute(a, v.replace(/#([\w-]+)/, `#$1-${n}`));
      }
    }
    svg2.setAttribute("class", "flag");
    svg2.setAttribute("aria-hidden", "true");
    svg2.setAttribute("preserveAspectRatio", "none");
    return svg2;
  }
  function langBadge(lang) {
    const svg2 = flagSvg(lang);
    return svg2 ? { node: svg2, flag: true } : { node: lang, flag: false };
  }
  var langFlag = flagSvg;
  function langName(lang) {
    return LANGUAGES[lang] || lang;
  }

  // src/view/card.js
  var SIZES_PX = { s: 200, m: 260, l: 340 };
  var MAX_TALL = 1.6;
  var icon = (d) => svg("svg", { class: "ic", viewBox: "0 0 24 24", width: "14", height: "14", fill: "currentColor", "aria-hidden": "true" }, svg("path", { d }));
  var BOOK = "M12 6.5C10.3 5.2 7.9 4.5 5 4.5c-1 0-2 .1-3 .3v14c1-.2 2-.3 3-.3 2.9 0 5.3.7 7 2 1.7-1.3 4.1-2 7-2 1 0 2 .1 3 .3v-14c-1-.2-2-.3-3-.3-2.9 0-5.3.7-7 2Zm-1 11.6c-1.7-.8-3.7-1.1-6-1.1-.4 0-.7 0-1 .1V6.6c.3 0 .7-.1 1-.1 2.4 0 4.4.5 6 1.5v10.1Zm9-1c-.3-.1-.6-.1-1-.1-2.3 0-4.3.3-6 1.1V8c1.6-1 3.6-1.5 6-1.5.3 0 .7 0 1 .1v10.5Z";
  var HEART2 = "M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2.1 0 3.6 1.1 4.4 2.4h2c.8-1.3 2.3-2.4 4.4-2.4 3.6 0 5.7 3.7 4.2 7.2C19.5 16.4 12 21 12 21Z";
  function compact(n) {
    if (n < 1e3) return String(n);
    const k = n / 1e3;
    return `${k < 10 ? Math.floor(k * 10) / 10 : Math.floor(k)}k`;
  }
  function createCard(item, { onRetry, onInfo } = {}) {
    const img = h("img", { loading: "lazy", decoding: "async", alt: "", referrerpolicy: "no-referrer-when-downgrade" });
    const tl = h("div", { class: "ov tl" });
    const heartSlot = h("span", { class: "heart-slot" });
    const info = h("button", {
      class: "info",
      type: "button",
      text: "i",
      title: "Tags and details",
      "aria-label": "Tags and details",
      onclick: (e) => {
        e.preventDefault();
        e.stopPropagation();
        onInfo?.(current);
      }
    });
    const tr = h("div", { class: "ov tr" }, heartSlot, info);
    const bl = h("div", { class: "ov bl" });
    const br = h("div", { class: "ov br" });
    const state = h("div", { class: "state", hidden: true });
    const titleText = h("span");
    const title = h("div", { class: "title" }, titleText);
    const thumb = h("div", { class: "thumb" }, img, tl, tr, bl, br, state);
    const el = h("a", { class: "card", href: item.url, dataset: { id: item.id } }, thumb, title);
    let lastThumb = null;
    let altIndex = 0;
    let current = item;
    img.addEventListener("error", () => {
      const alts = current.thumbAlts || [];
      if (altIndex < alts.length) img.src = alts[altIndex++];
    });
    function update(it, cls) {
      current = it;
      el.href = it.url;
      titleText.textContent = it.title;
      el.title = "";
      if (it.thumb !== lastThumb) {
        lastThumb = it.thumb;
        altIndex = 0;
        if (it.thumb) img.src = it.thumb;
        if (it.srcset) {
          img.sizes = `auto, ${SIZES_PX[cardSizeNow(settings.get("cardSize"))] || SIZES_PX.m}px`;
          img.srcset = it.srcset;
        }
      }
      if (it.w && it.h) thumb.style.aspectRatio = it.h / it.w > MAX_TALL ? `1 / ${MAX_TALL}` : `${it.w} / ${it.h}`;
      clear(tl);
      for (const w of cls.blocked) tl.append(highlightBadge(w, { hide: true }));
      for (const w of cls.highlights) {
        const on = cls.markedHighlights.includes(w);
        tl.append(highlightBadge(w, { off: !on }));
      }
      for (const name of cls.picked) tl.append(h("span", { class: "chip code", text: name }));
      clear(heartSlot);
      if (it.fav) heartSlot.append(h("span", { class: "heart", text: "♥", title: "In your favorites" }));
      clear(bl);
      const read = progressLabel(it.read, it.pages);
      if (read) bl.append(h("span", { class: ["chip", "ico", "read", read.done && "done"], title: read.done ? "Read to the end" : `Read up to page ${it.read.page}` }, icon(BOOK), read.text));
      else if (it.pages) bl.append(h("span", { class: "chip ico", title: `${it.pages} pages` }, icon(BOOK), String(it.pages)));
      if (it.favorites != null)
        bl.append(h("span", { class: "chip ico favs", title: `Favorited ${it.favorites.toLocaleString()} times` }, icon(HEART2), compact(it.favorites)));
      clear(br);
      if (it.language) {
        const b = langBadge(it.language);
        br.append(h("span", { class: ["chip", "lang", b.flag && "flag"], title: LANGUAGES[it.language] || it.language }, b.node));
      }
      el.classList.toggle("hl", cls.highlighted);
      el.classList.toggle("blocked", cls.blocked.length > 0);
      el.classList.toggle("hidden", !cls.visible);
      if (it.status === "loading") {
        state.hidden = false;
        clear(state).append(h("span", { class: "spin" }), "Loading tags…");
      } else if (it.status === "error") {
        state.hidden = false;
        clear(state).append(
          h("span", { text: it.error || "Failed" }),
          h("button", {
            class: "retry",
            text: "Retry",
            onclick: (e) => {
              e.preventDefault();
              e.stopPropagation();
              onRetry?.(it);
            }
          })
        );
      } else {
        state.hidden = true;
      }
    }
    return { el, update };
  }

  // src/view/tooltip.js
  var NS_ORDER = ["artist", "group", "circle", "parody", "character", "magazine", "publisher", "category", "female", "male", "mixed", "other", "tag"];
  var Tooltip = class {
    constructor(shadow) {
      this.back = h("div", { class: "sheet-back", hidden: true, onclick: () => this.closeSheet() });
      this.el = h("div", { class: "tip", hidden: true });
      shadow.append(this.back, this.el);
      this.onKey = (e) => e.key === "Escape" && this.closeSheet();
      let startY = null;
      this.el.addEventListener("touchstart", (e) => startY = this.el.scrollTop <= 0 ? e.touches[0].clientY : null, { passive: true });
      this.el.addEventListener("touchend", (e) => {
        if (startY != null && e.changedTouches[0].clientY - startY > 60) this.closeSheet();
        startY = null;
      });
      this.timer = null;
      this.item = null;
      this.onMove = (e) => {
        this.last = [e.clientX, e.clientY];
        this.place(e.clientX, e.clientY);
      };
    }
    get isSheet() {
      return this.el.classList.contains("sheet");
    }
    /** Show `getInfo()`'s item as a bottom sheet (touch screens). */
    sheet(getInfo, onNeedInfo) {
      clearTimeout(this.timer);
      const { item } = getInfo();
      if (item.tags == null) onNeedInfo?.(item);
      this.el.classList.add("sheet");
      this.el.style.left = this.el.style.top = "";
      this.render(getInfo);
      this.el.hidden = false;
      this.back.hidden = false;
      this.el.scrollTop = 0;
      document.addEventListener("keydown", this.onKey);
    }
    closeSheet() {
      if (!this.isSheet) return;
      this.el.classList.remove("sheet");
      this.el.hidden = true;
      this.back.hidden = true;
      this.getInfo = null;
      document.removeEventListener("keydown", this.onKey);
    }
    /** Show for `item` after the hover delay. `getInfo` returns { item, cls }. */
    hover(cardEl, getInfo, onNeedInfo) {
      if (this.isSheet) return;
      clearTimeout(this.timer);
      this.card = cardEl;
      cardEl.addEventListener("mousemove", this.onMove);
      this.timer = setTimeout(() => {
        const { item } = getInfo();
        if (item.tags == null) onNeedInfo?.(item);
        this.render(getInfo);
        this.el.hidden = false;
        if (this.last) this.place(...this.last);
      }, settings.get("hoverDelay"));
    }
    leave(cardEl) {
      clearTimeout(this.timer);
      if (this.isSheet) return;
      cardEl.removeEventListener("mousemove", this.onMove);
      if (this.card === cardEl) {
        this.el.hidden = true;
        this.card = null;
        this.getInfo = null;
      }
    }
    /** Re-render if this item is showing (e.g. its tags just arrived). */
    refresh(id) {
      if (this.getInfo && !this.el.hidden && this.getInfo().item.id === id) {
        this.render(this.getInfo);
        if (this.last) this.place(...this.last);
      }
    }
    render(getInfo) {
      this.getInfo = getInfo;
      const { item, cls, isMarked, isHidden } = getInfo();
      clear(this.el);
      const preview = settings.get("hoverPreview") && item.thumb;
      this.el.classList.toggle("wide", !!preview);
      this.el.classList.toggle("landscape", !!preview && isLandscape(item.w, item.h));
      this.el.append(h("div", { class: "t", text: item.title }));
      const side = h("div", { class: "side" });
      this.el.append(
        h(
          "div",
          { class: "cols" },
          preview ? h("img", {
            class: "preview",
            src: item.thumb,
            srcset: item.srcset || null,
            alt: "",
            // Size unknown until it loads (no w/h from the list): check then.
            onload: (e) => {
              const land = isLandscape(e.target.naturalWidth, e.target.naturalHeight);
              if (land === this.el.classList.contains("landscape")) return;
              this.el.classList.toggle("landscape", land);
              if (this.last) this.place(...this.last);
            }
          }) : null,
          side
        )
      );
      const meta = [
        item.pages && `${item.pages} pages`,
        item.language && [langFlag(item.language), langName(item.language)],
        item.category,
        item.favorites != null && `♥ ${item.favorites.toLocaleString()}`,
        item.fav && "in your favorites"
      ].filter(Boolean);
      if (meta.length) side.append(h("div", { class: "meta" }, meta.map((m, i) => [i ? " · " : null, m])));
      if (item.tags == null) {
        side.append(h("div", { class: "muted", text: item.status === "error" ? `Couldn't load tags: ${item.error}` : "Loading tags…" }));
        return;
      }
      if (!item.tags.length) {
        side.append(h("div", { class: "muted", text: "No tags" }));
        return;
      }
      const hlNames = new Set([...cls.highlights, ...cls.blocked].map((w) => w.name));
      const groups = /* @__PURE__ */ new Map();
      for (const t of item.tags) {
        const ns = PLAIN_NS.has(t.ns) && t.ns !== "female" && t.ns !== "male" && t.ns !== "mixed" ? "tag" : t.ns;
        if (!groups.has(ns)) groups.set(ns, []);
        groups.get(ns).push(t);
      }
      const order = [...groups.keys()].sort((a, b) => rank(a) - rank(b));
      if (cls.blocked.length) {
        side.append(h("div", { class: "ns-row" }, cls.blocked.map(
          (w) => h("span", { class: "tg hide", text: w.name, title: "Hide tag", style: w.color ? { "--hl": w.color, "--hl-fg": textOn(w.color) } : null })
        )));
      }
      if (cls.highlights.length) {
        side.append(h("div", { class: "ns-row" }, cls.highlights.map(
          (w) => h("span", { class: "tg hl", text: w.name, style: w.color ? { "--hl": w.color, "--hl-fg": textOn(w.color) } : null })
        )));
      }
      for (const ns of order) {
        const tags = groups.get(ns).filter((t) => !(PLAIN_NS.has(t.ns) && hlNames.has(t.name)));
        if (!tags.length) continue;
        tags.sort((a, b) => a.name.localeCompare(b.name));
        side.append(
          h(
            "div",
            { class: "ns-row" },
            h("span", { class: "ns-name", text: `${ns}:` }),
            tags.map((t) => h("span", { class: ["tg", isMarked?.(t) && "mark", isHidden?.(t) && "hide"], text: t.name }))
          )
        );
      }
    }
    place(x, y) {
      const el = this.el;
      if (this.isSheet) return;
      const pad = 14;
      const w = el.offsetWidth || (el.classList.contains("wide") ? 600 : 340);
      const hgt = el.offsetHeight || 200;
      let left = x + pad;
      let top = y + pad;
      if (left + w > innerWidth - 8) left = x - pad - w;
      if (top + hgt > innerHeight - 8) top = Math.max(8, innerHeight - 8 - hgt);
      el.style.left = `${Math.max(8, left)}px`;
      el.style.top = `${Math.max(8, top)}px`;
    }
  };
  function isLandscape(w, h2) {
    return w > 0 && h2 > 0 && w > h2 * 1.1;
  }
  function rank(ns) {
    const i = NS_ORDER.indexOf(ns);
    return i < 0 ? NS_ORDER.length : i;
  }

  // src/view/area.js
  var MODES = [
    ["all", "All", "▦", "All galleries, ticked tags highlighted (h)"],
    ["only", "Only", "◎", "Only galleries with a highlighted tag (o)"]
  ];
  var HIDE_MODES = {
    blur: ["Blur", "▒", "Galleries with a hidden tag are blurred (x: remove them instead)"],
    remove: ["Remove", "⊘", "Galleries with a hidden tag are removed (x: blur them instead)"]
  };
  var MAX_SUGGESTIONS = 12;
  var PANELS = {
    tags: {
      setting: "panelOpen",
      languages: true,
      authors: false,
      noun: "tag",
      hlTitle: "Highlight tags",
      hideTitle: "Hide tags",
      pickedTitle: "Tags",
      find: "Find a tag…",
      lists: (f) => [f.highlightTags, f.hiddenTags],
      keyOf: (name) => name,
      count: (counts, name) => nsCount(counts, PLAIN_NS, name),
      listedTag: (t, hl, hide) => PLAIN_NS.has(t.ns) && (hl.has(t.name) || hide.has(t.name))
    },
    authors: {
      setting: "authorPanelOpen",
      languages: false,
      authors: true,
      noun: "author",
      hlTitle: "Highlight authors",
      hideTitle: "Hide authors",
      pickedTitle: "Authors",
      find: "Find an author…",
      lists: (f) => [f.highlightAuthors, f.hiddenAuthors],
      keyOf: authorKey,
      count: (counts, name) => nsCount(counts, AUTHOR_NS, name),
      listedTag: (t, hl, hide) => AUTHOR_NS.has(t.ns) && (hl.has(t.name) || hide.has(t.name))
    }
  };
  function groupIcon() {
    return svg(
      "svg",
      { viewBox: "0 0 24 24", width: "16", height: "16", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" },
      svg("circle", { cx: "9", cy: "8", r: "3.5" }),
      svg("path", { d: "M2.5 20c0-3.6 2.9-6.5 6.5-6.5s6.5 2.9 6.5 6.5" }),
      svg("path", { d: "M16 4.6a3.5 3.5 0 0 1 0 6.8" }),
      svg("path", { d: "M18 13.8c2.1.8 3.5 3 3.5 6.2" })
    );
  }
  function tagIcon() {
    return svg(
      "svg",
      { viewBox: "0 0 24 24", width: "15", height: "15", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linejoin": "round", "aria-hidden": "true" },
      svg("path", { d: "M3 4.5V11l9.5 9.5a1.5 1.5 0 0 0 2.1 0l5.9-5.9a1.5 1.5 0 0 0 0-2.1L11 3H4.5A1.5 1.5 0 0 0 3 4.5Z" }),
      svg("circle", { cx: "7.5", cy: "7.5", r: "1.5", fill: "currentColor", stroke: "none" })
    );
  }
  var SORTS = [
    ["default", "Site order"],
    ["highlight-first", "Highlighted first"],
    ["fav-first", "Favorites first"],
    ["favs-desc", "Most favorited", "favCount"],
    ["pages-desc", "Most pages"],
    ["pages-asc", "Fewest pages"]
  ];
  var AreaView = class {
    constructor({ area, store, filter, site: site2, actions, primary }) {
      this.area = area;
      this.store = store;
      this.filter = filter;
      this.site = site2;
      this.actions = actions;
      this.primary = primary;
      this.cards = /* @__PURE__ */ new Map();
      this.pstate = { tags: { query: "", sug: 0, keepFocus: false }, authors: { query: "", sug: 0, keepFocus: false } };
      this.panelKey = {};
      this.busy = false;
      const { host, shadow, body } = createRoot("area");
      this.host = host;
      this.shadow = shadow;
      this.tooltip = new Tooltip(shadow);
      this.errorBox = h("div", { class: "error-box", hidden: true });
      this.grid = h("div", { class: area.kind === "row" ? "row" : "grid" });
      this.empty = h("div", { class: "empty", text: "Loading…" });
      this.sentinel = h("div", { class: "sentinel" });
      this.footer = h("div", { class: "footer" });
      const wrap = h("div", { class: "area" });
      if (area.title) wrap.append(h("div", { class: "area-title" }, area.title, this.miniStats = h("span", { class: "stats" })));
      if (primary) {
        wrap.append(this.buildToolbar());
        this.panels = {
          tags: h("div", { class: "panel", hidden: !settings.get("panelOpen") }),
          authors: h("div", { class: "panel authors", hidden: !settings.get("authorPanelOpen") })
        };
        wrap.append(this.panels.tags, this.panels.authors);
      }
      wrap.append(this.errorBox, this.empty, this.grid);
      if (area.paginate) wrap.append(this.footer, this.sentinel);
      body.append(wrap);
      this.visObserver = new IntersectionObserver((entries) => this.onVisible(entries), { rootMargin: "300px 0px" });
      this.endObserver = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) this.actions.onReachEnd?.();
      }, { rootMargin: "800px 0px" });
      if (area.paginate) this.endObserver.observe(this.sentinel);
      this.unsubs = [
        store.on("add", (items) => this.onAdd(items)),
        store.on("update", (it) => this.onUpdate(it)),
        filter.on("change", () => {
          this.refreshAll();
          this.syncToolbar();
        }),
        settings.on("change", ({ key }) => {
          applyTheme(this.host);
          if (key === "sort" || key === "*") this.applySort();
        })
      ];
      const onResize = () => {
        clearTimeout(this.resizeTimer);
        this.resizeTimer = setTimeout(() => applyTheme(this.host), 150);
      };
      addEventListener("resize", onResize);
      this.unsubs.push(() => removeEventListener("resize", onResize));
      this.shadow.addEventListener("mouseover", (e) => this.onHover(e));
      this.shadow.addEventListener("mouseout", (e) => this.onLeave(e));
    }
    destroy() {
      this.unsubs.forEach((u) => u());
      if (this.onDocDown) {
        document.removeEventListener("pointerdown", this.onDocDown, true);
        document.removeEventListener("keydown", this.onDocKey, true);
      }
      this.visObserver.disconnect();
      this.endObserver.disconnect();
      this.host.remove();
    }
    // ---------- toolbar ----------
    // One row on every screen. The area is a size container: as it narrows, the
    // stats get short, the extras (pages per load, settings, site view)
    // move into the ⋯ menu, and then the labels go, leaving each button's icon,
    // the same one it shows beside its label on wide screens (styles.css).
    buildToolbar() {
      const paginate = this.area.paginate;
      this.modeBtns = MODES.map(
        ([m, label, icon2, title]) => h(
          "button",
          { title, "aria-label": label, onclick: () => this.actions.setMode(m) },
          h("span", { class: "ic", text: icon2 }),
          h("span", { class: "lbl", text: label })
        )
      );
      this.hideBtn = h(
        "button",
        { class: "btn hidemode", onclick: () => this.actions.toggleHideMode() },
        this.hideIc = h("span", { class: "ic" }),
        this.hideLbl = h("span", { class: "lbl" })
      );
      this.statsEl = h("span", { class: "stats full" });
      this.statsShort = h("span", { class: "stats short", title: "Shown / loaded" });
      this.progress = h("div", { class: "progress", hidden: true }, this.progressBar = h("i"));
      this.tagCount = h("b", { class: "count" });
      this.panelBtn = h(
        "button",
        { class: "btn tagsbtn", title: "Tag panel (t)", "aria-label": "Tags", onclick: () => this.togglePanel() },
        h("span", { class: "ic" }, tagIcon()),
        h("span", { class: "lbl", text: "Tags" }),
        this.tagCount
      );
      this.authorCount = h("b", { class: "count" });
      this.authorBtn = h(
        "button",
        { class: "btn tagsbtn", title: "Author panel: artists, groups, circles (a)", "aria-label": "Authors", onclick: () => this.togglePanel(void 0, "authors") },
        h("span", { class: "ic" }, groupIcon()),
        h("span", { class: "lbl", text: "Authors" }),
        this.authorCount
      );
      const sortSelect = () => h(
        "select",
        { title: "Sort the loaded galleries", "aria-label": "Sort", onchange: (e) => settings.set("sort", e.target.value) },
        this.sorts().map(([v, label]) => h("option", { value: v, text: label, selected: this.sortMode() === v }))
      );
      this.sortSel = sortSelect();
      this.menuSort = sortSelect();
      const sort = h("label", { class: "btn sort" }, h("span", { class: "ic", text: "⇅" }), this.sortSel);
      const pages = () => parseInt(this.loadInput.value, 10) || 1;
      const syncPages = (from, to) => to.value = from.value;
      this.loadInput = h("input", { class: "num", type: "number", min: "1", value: "1", title: "Pages to load", oninput: () => syncPages(this.loadInput, this.menuPages) });
      this.menuPages = h("input", { class: "num", type: "number", min: "1", value: "1", oninput: () => syncPages(this.menuPages, this.loadInput) });
      this.loadBtn = h(
        "button",
        { class: "btn load", title: "Load more pages (l)", onclick: () => this.actions.loadMore(pages()) },
        h("span", { class: "ic", text: "+" }),
        h("span", { class: "lbl", text: "Load more" })
      );
      const settingsBtn = () => h("button", { class: "btn icon", text: "⚙", title: "Settings (s)", onclick: () => {
        this.closeMenu();
        this.actions.openSettings();
      } });
      const viewBtn = () => h("button", { class: "btn icon", text: "⇄", title: "Switch to the site's own view (v)", onclick: () => {
        this.closeMenu();
        this.actions.toggleView();
      } });
      this.menu = h(
        "div",
        { class: "menu", hidden: true },
        h("div", { class: "menu-head" }, h("span", { class: "brand", text: "HQoL – Your QoL H Tools" }), this.menuStats = h("span", { class: "stats" })),
        paginate ? h("label", { class: "menu-row" }, "Pages per load", this.menuPages) : null,
        h("label", { class: "menu-row sort-row" }, "Sort", this.menuSort),
        h("button", { class: "menu-row item", onclick: () => {
          this.closeMenu();
          this.actions.openSettings();
        } }, h("span", { text: "⚙" }), "Settings", h("kbd", { text: "s" })),
        h("button", { class: "menu-row item", onclick: () => {
          this.closeMenu();
          this.actions.toggleView();
        } }, h("span", { text: "⇄" }), "Site's own view", h("kbd", { text: "v" }))
      );
      this.menuBtn = h("button", { class: "btn icon more", text: "⋯", title: "More", "aria-haspopup": "menu", onclick: () => this.toggleMenu() });
      const bar = h(
        "div",
        { class: "toolbar" },
        h("span", { class: "brand", text: "HQoL", title: "HQoL – Your QoL H Tools" }),
        h("div", { class: "seg" }, this.modeBtns),
        this.hideBtn,
        this.panelBtn,
        this.authorBtn,
        sort,
        h("span", { class: "sep wide" }),
        this.statsEl,
        h("span", { class: "grow" }),
        this.statsShort,
        this.progress,
        paginate ? [h("span", { class: "wide" }, this.loadInput), this.loadBtn] : null,
        h("span", { class: "sep wide" }),
        h("span", { class: "wide" }, settingsBtn()),
        h("span", { class: "wide" }, viewBtn()),
        this.menuBtn,
        this.menu
      );
      this.onDocDown = (e) => {
        if (!this.menu.hidden && !e.composedPath().some((el) => el === this.menu || el === this.menuBtn)) this.closeMenu();
      };
      this.onDocKey = (e) => {
        if (e.key === "Escape" && !this.menu.hidden) this.closeMenu();
      };
      document.addEventListener("pointerdown", this.onDocDown, true);
      document.addEventListener("keydown", this.onDocKey, true);
      this.syncToolbar();
      return bar;
    }
    toggleMenu(force) {
      if (!this.menu) return;
      this.menu.hidden = force != null ? !force : !this.menu.hidden;
      this.menuBtn.classList.toggle("on", !this.menu.hidden);
    }
    closeMenu() {
      this.toggleMenu(false);
    }
    syncToolbar() {
      if (!this.primary) return;
      this.modeBtns.forEach((b, i) => b.classList.toggle("on", MODES[i][0] === this.filter.mode));
      const [label, icon2, title] = HIDE_MODES[this.filter.hideMode];
      this.hideLbl.textContent = label;
      this.hideIc.textContent = icon2;
      this.hideBtn.title = title;
      this.hideBtn.setAttribute("aria-label", `Hidden galleries: ${label}`);
      this.hideBtn.classList.toggle("on", this.filter.hideMode === "remove");
      this.panelBtn.classList.toggle("on", !this.panels?.tags.hidden);
      this.authorBtn.classList.toggle("on", !this.panels?.authors.hidden);
      const keys = [...this.filter.marked, ...this.filter.hidden];
      const authors = keys.filter(isAuthorKey).length;
      for (const [el, n] of [[this.tagCount, keys.length - authors], [this.authorCount, authors]]) {
        el.textContent = n ? String(n) : "";
        el.hidden = !n;
      }
      const remaining = this.store.pageMax - this.store.pageLoaded;
      if (this.area.paginate) {
        this.loadBtn.disabled = this.busy || remaining <= 0;
        for (const input of [this.loadInput, this.menuPages]) {
          input.max = String(Math.max(1, remaining));
          input.disabled = remaining <= 0;
        }
      }
    }
    togglePanel(force, kind = "tags") {
      const panel = this.panels?.[kind];
      if (!panel) return;
      panel.hidden = force != null ? !force : !panel.hidden;
      settings.set(PANELS[kind].setting, !panel.hidden);
      if (!panel.hidden) this.renderPanel(kind);
      this.syncToolbar();
    }
    // ---------- panels ----------
    // Two panels, Tags and Authors, drawn by one renderer from PANELS; both can
    // be open (Tags above Authors).
    schedulePanel() {
      clearTimeout(this.panelTimer);
      this.panelTimer = setTimeout(() => {
        for (const kind of Object.keys(PANELS)) if (this.panelKey[kind] !== this.panelStateKey()) this.renderPanel(kind);
      }, 150);
    }
    panelStateKey() {
      return `${this.store.rev}:${this.filter.rev}`;
    }
    /** Render one panel, or every open one. */
    renderPanel(kind) {
      if (!kind) return Object.keys(PANELS).forEach((k) => this.renderPanel(k));
      const panel = this.panels?.[kind];
      if (!panel || panel.hidden) return;
      const P = PANELS[kind];
      const st = this.pstate[kind];
      this.panelKey[kind] = this.panelStateKey();
      const active = this.shadow.activeElement;
      const focused = active?.classList.contains("search") && panel.contains(active);
      clear(panel);
      const counts = this.store.tagCounts();
      const f = this.filter;
      if (P.languages && this.site.capabilities?.language) {
        const langs = [...this.store.languageCounts()].sort((a, b) => b[1] - a[1]);
        if (langs.length) {
          panel.append(
            h(
              "div",
              null,
              h(
                "div",
                { class: "group-head" },
                "Language",
                h("span", { class: "muted", text: f.languages.size ? "" : "(all shown)" }),
                h("span", { class: "grow" }),
                f.languages.size ? h("button", { class: "link", text: "Show all", onclick: () => {
                  f.languages.clear();
                  f.emit("change", { what: "languages" });
                } }) : null
              ),
              h(
                "div",
                { class: "tags" },
                langs.map(
                  ([code, n]) => this.tagChip({
                    badge: langFlag(code),
                    label: langName(code),
                    count: n,
                    on: f.languages.has(code),
                    onchange: (on) => f.toggleLanguage(code, on)
                  })
                )
              )
            )
          );
        }
      }
      const listGroup = (title, entries, hide) => {
        const keys = entries.map((w) => P.keyOf(w.name));
        const set = hide ? f.hidden : f.marked;
        const setAll = (on) => hide ? f.setHidden(keys, on) : f.setTags(keys, on);
        return h(
          "div",
          null,
          h(
            "div",
            { class: "group-head" },
            title,
            keys.length ? null : h("span", { class: "muted", text: "(none: add them in settings)" }),
            h("span", { class: "grow" }),
            keys.length ? h("button", { class: "link", text: "All", onclick: () => setAll(true) }) : null,
            keys.length ? h("button", { class: "link", text: "None", onclick: () => setAll(false) }) : null
          ),
          h(
            "div",
            { class: "tags" },
            entries.map(
              (w) => this.tagChip({
                // Name only when the badge reads differently ("ntr" → netorare).
                label: shownAs(w) === w.name ? "" : w.name,
                badge: highlightBadge(w, { hide }),
                count: P.count(counts, w.name),
                on: set.has(P.keyOf(w.name)),
                hl: true,
                onchange: (on) => hide ? f.toggleHidden(P.keyOf(w.name), on) : f.toggleTag(P.keyOf(w.name), on)
              })
            )
          )
        );
      };
      const [hlList, hideList] = P.lists(f);
      panel.append(listGroup(P.hlTitle, hlList, false), listGroup(P.hideTitle, hideList, true));
      const hlSet = new Set(hlList.map((w) => P.keyOf(w.name)));
      const hideSet = new Set(hideList.map((w) => P.keyOf(w.name)));
      const mine = (key) => isAuthorKey(key) === P.authors;
      const listedTag = (c) => P.listedTag(c.tag, new Set(hlList.map((w) => w.name)), new Set(hideList.map((w) => w.name)));
      const picked = [
        ...[...f.marked].filter((k) => mine(k) && !hlSet.has(k)).map((key) => ({ key, hide: false })),
        ...[...f.hidden].filter((k) => mine(k) && !hideSet.has(k)).map((key) => ({ key, hide: true }))
      ].sort((a, b) => a.key.localeCompare(b.key));
      const q = st.query.trim().toLowerCase();
      let sugs = [];
      if (q) {
        sugs = [...counts.values()].filter((c) => mine(c.key) && !f.marked.has(c.key) && !f.hidden.has(c.key) && !listedTag(c)).map((c) => ({ c, at: c.tag.name.startsWith(q) || c.key.startsWith(q) ? 0 : c.key.includes(q) ? 1 : -1 })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at || b.c.count - a.c.count || a.c.key.localeCompare(b.c.key)).slice(0, MAX_SUGGESTIONS).map((x) => x.c);
      }
      st.sug = Math.min(st.sug || 0, Math.max(0, sugs.length - 1));
      const add = (key, hide = false) => {
        st.query = "";
        st.sug = 0;
        st.keepFocus = true;
        hide ? f.toggleHidden(key, true) : f.toggleTag(key, true);
        this.renderPanel(kind);
      };
      const search = h("input", {
        class: "search",
        type: "search",
        placeholder: P.find,
        title: `Enter: highlight the ${P.noun}. Shift+Enter: hide galleries with it`,
        autocomplete: "off",
        value: st.query,
        oninput: (e) => {
          st.query = e.target.value;
          st.sug = 0;
          this.renderPanel(kind);
        },
        onkeydown: (e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!sugs.length) return;
            st.sug = (st.sug + (e.key === "ArrowDown" ? 1 : -1) + sugs.length) % sugs.length;
            this.renderPanel(kind);
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (sugs[st.sug]) add(sugs[st.sug].key, e.shiftKey);
          } else if (e.key === "Escape") {
            e.stopPropagation();
            st.query = "";
            this.renderPanel(kind);
          }
        }
      });
      const nsOf = (key) => {
        const i = key.indexOf(":");
        return i > 0 ? [key.slice(0, i), key.slice(i + 1)] : [null, key];
      };
      panel.append(
        h(
          "div",
          null,
          h(
            "div",
            { class: "group-head" },
            P.pickedTitle,
            h("span", { class: "muted", text: picked.length ? "" : "(none picked)" }),
            h("span", { class: "grow" }),
            picked.length ? h("button", {
              class: "link",
              text: "Clear",
              onclick: () => {
                f.setTags(picked.filter((p) => !p.hide).map((p) => p.key), false);
                f.setHidden(picked.filter((p) => p.hide).map((p) => p.key), false);
              }
            }) : null
          ),
          h(
            "div",
            { class: "tags picked" },
            picked.map(({ key, hide }) => {
              const [ns, name] = nsOf(key);
              const n = counts.get(key)?.count;
              const flip = () => hide ? f.toggleTag(key, true) : f.toggleHidden(key, true);
              return h(
                "span",
                {
                  class: ["tag on pill", hide && "hide"],
                  role: "button",
                  tabindex: "0",
                  title: hide ? `Hidden: ${key}. Click to highlight it instead` : `Highlighted: ${key}. Click to hide it instead`,
                  onclick: flip,
                  onkeydown: (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), flip())
                },
                hide ? h("span", { class: "ic", text: "⊘" }) : null,
                ns ? h("span", { class: "ns", text: `${ns}:` }) : null,
                h("span", { class: "name", text: name }),
                n != null ? h("span", { class: "count", text: String(n) }) : null,
                h("button", {
                  class: "x",
                  text: "×",
                  title: `Remove ${key}`,
                  "aria-label": `Remove ${key}`,
                  onclick: (e) => {
                    e.stopPropagation();
                    hide ? f.toggleHidden(key, false) : f.toggleTag(key, false);
                  }
                })
              );
            }),
            h(
              "div",
              { class: "finder" },
              search,
              q ? h(
                "div",
                { class: "sugs", role: "listbox" },
                sugs.length ? sugs.map(
                  (c, i) => h(
                    "div",
                    {
                      class: ["sug", i === st.sug && "sel"],
                      role: "option",
                      onmousedown: (e) => {
                        e.preventDefault();
                        add(c.key);
                      },
                      // mousemove, not mouseenter: a list opening under a resting pointer must not move the selection.
                      onmousemove: () => {
                        if (st.sug === i) return;
                        st.sug = i;
                        panel.querySelectorAll(".sug").forEach((el, j) => el.classList.toggle("sel", j === i));
                      }
                    },
                    c.tag.ns !== "tag" ? h("span", { class: "ns", text: `${c.tag.ns}:` }) : null,
                    h("span", { class: "name", text: c.tag.name }),
                    h("span", { class: "count", text: String(c.count) }),
                    h("button", {
                      class: "sug-hide",
                      text: "⊘",
                      title: "Hide galleries with this (Shift+Enter)",
                      "aria-label": `Hide ${c.key}`,
                      onmousedown: (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        add(c.key, true);
                      }
                    })
                  )
                ) : h("div", { class: "sug none", text: counts.size ? `No ${P.noun} matches` : `${P.pickedTitle} appear as galleries load` })
              ) : null
            )
          )
        )
      );
      if (focused || st.keepFocus) {
        st.keepFocus = false;
        search.focus();
        search.setSelectionRange(search.value.length, search.value.length);
      }
    }
    tagChip({ ns, label, badge, count, on, hl, onchange }) {
      const box = h("input", { type: "checkbox", checked: on, onchange: (e) => onchange(e.target.checked) });
      return h(
        "label",
        { class: ["tag", on && "on", hl && "hl"] },
        box,
        ns ? h("span", { class: "ns", text: `${ns}:` }) : null,
        badge || null,
        label ? h("span", { class: "name", text: label }) : null,
        count != null ? h("span", { class: "count", text: String(count) }) : null
      );
    }
    // ---------- grid ----------
    info(item) {
      return { item, cls: this.filter.classify(item), isMarked: (t) => this.filter.isMarked(t), isHidden: (t) => this.filter.isHidden(t) };
    }
    onAdd(items) {
      const frag = document.createDocumentFragment();
      for (const it of items) {
        const card = createCard(it, { onRetry: (x) => this.actions.retry(x), onInfo: (x) => this.openSheet(x.id) });
        card.update(it, this.filter.classify(it));
        this.cards.set(it.id, card);
        frag.append(card.el);
        this.visObserver.observe(card.el);
      }
      this.grid.append(frag);
      this.applySort();
      this.afterChange();
    }
    onUpdate(it) {
      const card = this.cards.get(it.id);
      if (card) card.update(it, this.filter.classify(it));
      if (this.sortMode() !== "default") this.applySort();
      this.tooltip.refresh(it.id);
      this.afterChange();
    }
    /** The sorts this site can do (some need data only some sites have). */
    sorts() {
      return SORTS.filter(([, , cap]) => !cap || this.site.capabilities?.[cap]);
    }
    /** The sort setting, or "default" where this site can't do it. */
    sortMode() {
      const mode = settings.get("sort");
      return this.sorts().some(([v]) => v === mode) ? mode : "default";
    }
    /** Sort with CSS `order`, so cards never move in the DOM. */
    applySort() {
      clearTimeout(this.sortTimer);
      this.sortTimer = setTimeout(() => {
        const mode = this.sortMode();
        const list = this.store.list();
        if (this.sortSel) this.sortSel.value = this.menuSort.value = mode;
        const idx = new Map(list.map((it, i) => [it.id, i]));
        const key = {
          default: () => 0,
          "highlight-first": (it) => this.filter.classify(it).highlighted ? 0 : 1,
          "fav-first": (it) => it.fav ? 0 : 1,
          "pages-desc": (it) => -(it.pages || 0),
          "pages-asc": (it) => it.pages || 1e9,
          "favs-desc": (it) => -(it.favorites ?? -1)
        }[mode] || (() => 0);
        const sorted = [...list].sort((a, b) => key(a) - key(b) || idx.get(a.id) - idx.get(b.id));
        sorted.forEach((it, i) => {
          const c = this.cards.get(it.id);
          if (c) c.el.style.order = mode === "default" ? "" : String(i);
        });
      }, 50);
    }
    refreshAll() {
      this.applySort();
      for (const it of this.store.list()) this.cards.get(it.id)?.update(it, this.filter.classify(it));
      this.syncToolbar();
      this.afterChange(true);
    }
    afterChange(panelNow = false) {
      this.empty.hidden = this.store.order.length > 0 || this.busy;
      if (!this.store.order.length && !this.busy) this.empty.textContent = "Nothing here.";
      clearTimeout(this.statsTimer);
      this.statsTimer = setTimeout(() => this.renderStats(), 60);
      if (panelNow) this.renderPanel();
      else this.schedulePanel();
    }
    setBusy(busy, label) {
      this.busy = busy;
      if (busy && !this.store.order.length) {
        this.empty.hidden = false;
        this.empty.textContent = label || "Loading…";
      }
      this.syncToolbar();
      this.renderFooter();
      this.afterChange();
    }
    setError(msg) {
      this.errorBox.hidden = !msg;
      this.errorBox.textContent = msg || "";
    }
    setProgress(done2, total) {
      if (!this.progress) return;
      this.progress.hidden = !total || done2 >= total;
      this.progressBar.style.width = total ? `${Math.round(done2 / total * 100)}%` : "0";
      this.progress.title = `Tags: ${done2} / ${total}`;
    }
    renderStats() {
      let shown = 0, hidden = 0, blurred = 0, pending = 0, failed = 0;
      for (const it of this.store.items.values()) {
        const c = this.filter.classify(it);
        if (c.visible) shown++;
        else hidden++;
        if (c.visible && c.blocked.length) blurred++;
        if (it.tags == null) it.status === "error" ? failed++ : pending++;
      }
      const s = this.store;
      const pages = s.pageLoaded > s.pageFirst ? `${s.pageFirst}–${s.pageLoaded}` : `${s.pageLoaded}`;
      const parts = [
        ["Shown", shown],
        ["Hidden", hidden],
        ...blurred ? [["Blurred", blurred]] : []
      ];
      const el = this.statsEl || this.miniStats;
      if (!el) return;
      clear(el);
      if (!this.primary) {
        el.textContent = `${shown} shown${hidden ? `, ${hidden} hidden` : ""}`;
        return;
      }
      parts.forEach(([k, v], i) => el.append(i ? " · " : "", `${k} `, h("b", { text: String(v) })));
      if (this.area.paginate) el.append(" · Page ", h("b", { text: pages }), ` of ${s.pageMax}`);
      if (pending) el.append(" · ", h("span", { text: `${pending} loading` }));
      if (failed) el.append(" · ", h("span", { class: "bad", text: `${failed} failed` }));
      const short = this.statsShort;
      if (short) {
        clear(short);
        short.append(h("b", { text: String(shown) }), `/${shown + hidden}`);
        if (failed) short.append(" ", h("span", { class: "bad", text: `${failed}✕` }));
        short.title = el.title = el.textContent;
        this.menuStats.textContent = el.textContent;
      }
    }
    renderFooter() {
      if (!this.area.paginate) return;
      clear(this.footer);
      const s = this.store;
      const remaining = s.pageMax - s.pageLoaded;
      if (this.busy) this.footer.append(h("span", { class: "spin" }), "Loading…");
      else if (remaining > 0) {
        this.footer.append(
          h("button", { class: "btn primary", text: `Load page ${s.pageLoaded + 1}`, onclick: () => this.actions.loadMore(1) }),
          h("span", { class: "muted", text: `${remaining} more page${remaining > 1 ? "s" : ""}` })
        );
      } else if (s.order.length) this.footer.append(h("span", { class: "muted", text: "End of the list" }));
      const href = this.site.pageHref;
      if (href && !this.busy) {
        if (s.pageFirst > 1) this.footer.prepend(h("a", { class: "btn ghost", href: href(location, s.pageFirst - 1), text: `← Page ${s.pageFirst - 1}` }));
        if (remaining > 0) this.footer.append(h("a", { class: "btn ghost", href: href(location, s.pageLoaded + 1), text: `Go to page ${s.pageLoaded + 1} →`, title: "Open the next page instead of adding it here" }));
      }
    }
    onVisible(entries) {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const id = e.target.dataset.id;
        const it = this.store.items.get(id);
        if (it && it.tags == null && it.status !== "error") this.actions.needInfo(it, 30);
      }
    }
    /** Touch screens: the info button shows the tooltip's content as a bottom sheet. */
    openSheet(id) {
      this.tooltip.sheet(
        () => this.info(this.store.items.get(id) || { id, title: "", tags: [] }),
        (it) => this.actions.needInfo(it, 100)
      );
    }
    onHover(e) {
      if (NO_HOVER()) return;
      const card = e.target.closest?.(".card");
      if (!card || card === this.hoverCard) return;
      if (this.hoverCard) this.tooltip.leave(this.hoverCard);
      this.hoverCard = card;
      const id = card.dataset.id;
      this.tooltip.hover(
        card,
        () => this.info(this.store.items.get(id) || { id, title: "", tags: [] }),
        (it) => this.actions.needInfo(it, 100)
      );
    }
    onLeave(e) {
      const card = e.target.closest?.(".card");
      if (!card || card.contains(e.relatedTarget)) return;
      this.tooltip.leave(card);
      if (this.hoverCard === card) this.hoverCard = null;
    }
  };
  var NO_HOVER = () => matchMedia("(hover: none)").matches;
  function nsCount(counts, nsSet, name) {
    let n = 0;
    for (const c of counts.values()) if (nsSet.has(c.tag.ns) && c.tag.name === name) n += c.count;
    return n;
  }

  // src/features/area.js
  var HIDDEN = "data-hqol-hidden";
  var WIDE = "data-hqol-wide";
  var AreaController = class {
    constructor(ctx, route, area, { primary, restore }) {
      this.ctx = ctx;
      this.route = route;
      this.area = area;
      this.primary = primary;
      this.restore = restore;
      this.store = new AreaStore();
      this.store.pageFirst = this.store.pageLoaded = this.store.pageMax = area.page || 1;
      this.inflight = /* @__PURE__ */ new Set();
      this.infoTotal = 0;
      this.infoDone = 0;
      this.hiddenEls = /* @__PURE__ */ new Set();
      this.wideEls = /* @__PURE__ */ new Set();
      this.dead = false;
    }
    resolveContainer() {
      const c = this.area.container;
      return typeof c === "function" ? c(document) : document.querySelector(c);
    }
    async mount() {
      let container = this.resolveContainer();
      if (!container && typeof this.area.container === "string") container = await waitFor(this.area.container, { timeout: 8e3 });
      if (this.dead) return false;
      if (!container) {
        log.debug("no container for area", this.area.key);
        return false;
      }
      const { ctx, store } = this;
      this.view = new AreaView({
        area: this.area,
        store,
        filter: ctx.filter,
        site: ctx.site,
        primary: this.primary,
        actions: {
          setMode: (m) => {
            ctx.filter.setMode(m);
            settings.set("mode", m);
          },
          toggleHideMode: () => ctx.toggleHideMode(),
          loadMore: (n) => this.loadMore(n),
          retry: (it) => this.needInfo(it, 100, true),
          needInfo: (it, p) => this.needInfo(it, p),
          onReachEnd: () => settings.get("infiniteScroll") && !this.view.busy && this.loadMore(1),
          openSettings: () => ctx.openSettings(),
          toggleView: () => ctx.toggleView()
        }
      });
      this.place(container);
      this.keepAlive = setInterval(() => this.place(), 700);
      this.unsubs = [
        ctx.filter.on("change", () => this.primary && ctx.saveView()),
        ctx.events.on("favs", () => this.applyFavs()),
        ...ctx.reading ? [ctx.reading.on("change", (c) => this.applyRead(c))] : [],
        settings.on("change", ({ key }) => (key === "readerRemember" || key === "*") && ctx.reading && this.applyRead({ all: true }))
      ];
      await this.loadPage(this.store.pageLoaded, true);
      const want = this.restore?.p;
      if (this.area.paginate && want > this.store.pageLoaded) await this.loadMore(want - this.store.pageLoaded, { quiet: true });
      return true;
    }
    /** Put our host before the site's container and hide the site's elements. Re-run if the site re-renders. */
    place(container = this.resolveContainer()) {
      if (this.dead || !container) return;
      const host = this.view.host;
      if (host.nextElementSibling !== container) container.before(host);
      this.hide(container);
      if (this.area.widen) this.widen(host);
      for (const sel of this.area.hide || []) document.querySelectorAll(sel).forEach((el) => this.hide(el));
    }
    /** Lift max-width on the site's wrappers around our host, so the grid can use the page width. */
    widen(host) {
      const want = /* @__PURE__ */ new Set();
      for (let el = host.parentElement; el && el !== document.body; el = el.parentElement) {
        const max = getComputedStyle(el).maxWidth;
        if (el.hasAttribute(WIDE) || max !== "none" && !max.endsWith("%")) want.add(el);
      }
      for (const el of this.wideEls) if (!want.has(el)) el.removeAttribute(WIDE);
      for (const el of want) el.setAttribute(WIDE, "");
      this.wideEls = want;
    }
    hide(el) {
      if (!el.hasAttribute(HIDDEN)) el.setAttribute(HIDDEN, "");
      this.hiddenEls.add(el);
    }
    destroy() {
      this.dead = true;
      clearInterval(this.keepAlive);
      this.unsubs?.forEach((u) => u());
      for (const el of this.hiddenEls) el.removeAttribute(HIDDEN);
      this.hiddenEls.clear();
      for (const el of this.wideEls) el.removeAttribute(WIDE);
      this.wideEls.clear();
      this.view?.destroy();
    }
    async loadPage(n, first = false) {
      const { ctx, store, view } = this;
      view.setBusy(true, first ? "Loading galleries…" : `Loading page ${n}…`);
      view.setError(null);
      try {
        const { items, page } = await ctx.site.loadArea(ctx, this.route, this.area, n);
        if (this.dead) return false;
        await Promise.all([ctx.galleries?.load(items.map((it) => it.id)), ctx.reading?.load()]);
        if (this.dead) return false;
        for (const it of items) this.prepare(it);
        if (this.route.favoritesPage) ctx.addFavorites?.(items.map((it) => it.id));
        store.pageMax = Math.max(page.last || n, n);
        store.pageLoaded = Math.max(store.pageLoaded, n);
        const added = store.add(items);
        this.queueInfo(added);
        for (const it of added) if (this.stale?.has(it.id)) this.needInfo(it, 1, true, true);
        return true;
      } catch (e) {
        if (this.dead) return false;
        log.warn("load failed", e);
        const msg = e.kind === "challenge" ? "The site is showing a bot check. Open any page of the site in a tab, then reload." : `Couldn't load page ${n}: ${e.message}`;
        view.setError(msg);
        if (first && !store.order.length) ctx.fallback?.(msg);
        return false;
      } finally {
        if (!this.dead) view.setBusy(false);
      }
    }
    async loadMore(count = 1, { quiet = false } = {}) {
      if (this.loadingMore || this.dead) return;
      this.loadingMore = true;
      try {
        for (let i = 0; i < count; i++) {
          const n = this.store.pageLoaded + 1;
          if (n > this.store.pageMax) {
            if (!quiet && i === 0) toast("No more pages");
            break;
          }
          if (!await this.loadPage(n)) break;
        }
        if (this.primary) this.ctx.saveView();
      } finally {
        this.loadingMore = false;
      }
    }
    /** Fill an item from the cache and the known favorites. */
    prepare(it) {
      const { ctx } = this;
      const hit = ctx.galleries?.peek(it.id);
      if (hit?.gone) Object.assign(it, { status: "error", error: "Not found" });
      else if (hit && it.tags == null) {
        Object.assign(it, hit.info, { status: "ok" });
        if (hit.stale) (this.stale || (this.stale = /* @__PURE__ */ new Set())).add(it.id);
      }
      if (it.fav == null && ctx.favIds) it.fav = ctx.favIds.has(it.id);
      it.read = settings.get("readerRemember") ? ctx.reading?.get(it.id) || null : null;
    }
    applyFavs() {
      const ids = this.ctx.favIds;
      if (!ids) return;
      for (const it of this.store.items.values()) {
        const fav = ids.has(it.id);
        if (it.fav !== fav && !(this.route.favoritesPage && it.fav)) this.store.update(it.id, { fav });
      }
    }
    /** Reading progress changed (here or in another tab): update those cards. */
    applyRead({ id, all } = {}) {
      const on = settings.get("readerRemember");
      const ids = all ? [...this.store.items.keys()] : id && this.store.items.has(id) ? [id] : [];
      for (const k of ids) {
        const read = on ? this.ctx.reading.get(k) : null;
        if (JSON.stringify(read) !== JSON.stringify(this.store.items.get(k).read || null)) this.store.update(k, { read });
      }
    }
    /** Background info fetch for every item that needs it. */
    queueInfo(items) {
      for (const it of items) if (this.ctx.site.needsInfo(it)) this.needInfo(it, 10);
      this.updateProgress();
    }
    /** quiet: background refresh of cached info; the card keeps its state and errors are ignored. */
    async needInfo(it, priority = 10, force = false, quiet = false) {
      const { ctx, store } = this;
      if (!force && (!ctx.site.needsInfo(it) || it.status === "error")) return;
      if (this.inflight.has(it.id)) {
        ctx.queue.bump(`g:${it.id}`, priority);
        return;
      }
      this.inflight.add(it.id);
      if (!quiet) this.infoTotal++;
      if (!quiet && it.status !== "loading") store.update(it.id, { status: "loading", error: null });
      try {
        const info = await ctx.site.fetchInfo(ctx, it, priority);
        if (this.dead) return;
        const keep = { tags: info.tags, pages: info.pages ?? it.pages, language: info.language ?? it.language };
        ctx.galleries?.put(it.id, keep);
        this.stale?.delete(it.id);
        const patch = { ...keep, status: "ok" };
        if (info.fav != null) patch.fav = info.fav;
        store.update(it.id, patch);
      } catch (e) {
        if (this.dead || e.kind === "aborted") return;
        if (e.status === 404) ctx.galleries?.putGone(it.id);
        if (quiet) return;
        store.update(it.id, { status: "error", error: e.kind === "challenge" ? "Bot check" : e.status ? `HTTP ${e.status}` : "Failed" });
      } finally {
        this.inflight.delete(it.id);
        if (!quiet) this.infoDone++;
        this.updateProgress();
      }
    }
    updateProgress() {
      this.view?.setProgress(this.infoDone, this.infoTotal);
    }
  };

  // src/features/favorites.js
  var FAV_TTL = 6 * 3600 * 1e3;
  function initFavorites(app) {
    const fav = app.site.favorites;
    if (!fav) return;
    const cached = app.cache.get("favs") || app.cache.get("favs-partial")?.ids;
    if (cached) app.favIds = new Set(cached);
    app.loadFavorites = async (force = false) => {
      if (!fav.loadAll || !fav.available?.()) return;
      if (!force && app.cache.get("favs")) return;
      if (app.favLoading) return;
      app.favLoading = true;
      const state = force ? null : app.cache.get("favs-partial");
      try {
        const ids = await fav.loadAll(app, {
          state,
          onPage: ({ ids: ids2, page, done: done2 }) => {
            app.favIds = /* @__PURE__ */ new Set([...app.favIds || [], ...ids2]);
            if (!done2) app.cache.set("favs-partial", { page, ids: [...ids2] }, FAV_TTL);
            app.events.emit("favs");
          }
        });
        if (!ids) return;
        app.favIds = ids;
        app.cache.set("favs", [...ids], FAV_TTL);
        app.cache.delete("favs-partial");
        app.events.emit("favs");
        log.debug("favorites loaded", ids.size);
      } catch (e) {
        log.debug("favorites paused", e?.status || e?.message);
      } finally {
        app.favLoading = false;
      }
    };
    app.addFavorites = (ids) => {
      if (!ids.length) return;
      app.favIds = /* @__PURE__ */ new Set([...app.favIds || [], ...ids]);
    };
    const set = (id, on) => {
      if (!app.favIds) app.favIds = /* @__PURE__ */ new Set();
      if (on) app.favIds.add(id);
      else app.favIds.delete(id);
      app.cache.set("favs", [...app.favIds], FAV_TTL);
      app.events.emit("favs");
    };
    app.setFavorite = async (id, on) => {
      if (!fav.set) throw new Error("not supported on this site");
      const now = await fav.set(app, id, on);
      set(String(id), !!now);
      return !!now;
    };
    onSiteResponse(
      (url, method) => !!fav.watch?.(url, method),
      async ({ url, method, status, text }) => {
        if (status < 200 || status >= 300) return;
        const hit = fav.watch(url, method);
        if (!hit) return;
        if (!hit.id) return app.loadFavorites(true);
        let on = hit.fav;
        if (on === void 0 && fav.fromResponse) on = fav.fromResponse(text);
        if (on === void 0 && fav.check) {
          try {
            on = await fav.check(app, hit.id);
          } catch {
            return;
          }
        }
        if (on !== void 0) set(String(hit.id), !!on);
      }
    );
  }

  // src/features/gallery.js
  function onGalleryPage(app, route) {
    const { site: site2 } = app;
    if (!site2.parseGalleryPage || !route.galleryId) return;
    try {
      const info = site2.parseGalleryPage(document);
      if (info?.tags?.length) {
        app.galleries?.put(route.galleryId, { tags: info.tags, pages: info.pages ?? null, language: info.language ?? null });
        log.debug("cached gallery", route.galleryId, info.tags.length, "tags");
      }
      if (info?.fav != null && app.favIds) {
        if (info.fav) app.favIds.add(route.galleryId);
        else app.favIds.delete(route.galleryId);
      }
    } catch (e) {
      log.warn("gallery parse failed", e);
    }
  }

  // src/core/pageloader.js
  var MAX_ACTIVE = 3;
  var PageLoader = class extends Emitter {
    /**
     * pages: [{ src, alts? }]. makeImage() -> an object with src/onload/onerror
     * (an HTMLImageElement in the page; a fake in tests).
     */
    constructor(pages, { preload = 30, maxActive = MAX_ACTIVE, makeImage, known, stallMs = 0, timers = globalThis } = {}) {
      super();
      this.pages = pages;
      this.preload = preload;
      this.maxActive = maxActive;
      this.makeImage = makeImage || (() => new Image());
      this.known = known || (() => null);
      this.stallMs = stallMs;
      this.timers = timers;
      this.state = pages.map(() => ({ status: "idle", img: null, tries: 0 }));
      this.cur = 0;
      this.active = 0;
      this.stopped = false;
    }
    /** Page indexes in the order they should load, from page `cur`. */
    order(cur = this.cur) {
      const n = this.pages.length;
      const out = [cur];
      for (let i = cur + 1; i <= Math.min(n - 1, cur + this.preload); i++) out.push(i);
      if (cur > 0) out.push(cur - 1);
      return out;
    }
    focus(cur) {
      this.cur = Math.max(0, Math.min(this.pages.length - 1, cur));
      this.pump();
    }
    /** Make sure page i loads (strip mode: pages scrolled into view). */
    want(i) {
      if (this.state[i]?.status === "idle") this.start(i);
    }
    pump() {
      if (this.stopped) return;
      for (const i of this.order()) {
        const st = this.state[i];
        if (st.status !== "idle") continue;
        if (this.active >= this.maxActive && i !== this.cur) break;
        this.start(i);
      }
    }
    start(i) {
      const st = this.state[i];
      const page = this.pages[i];
      const urls = [page.src, ...page.alts || []].filter(Boolean);
      const seen = this.known(page.src);
      if (seen && !urls.includes(seen)) urls.unshift(seen);
      else if (seen) urls.unshift(...urls.splice(urls.indexOf(seen), 1));
      const img = st.img || this.makeImage();
      st.img = img;
      st.status = "loading";
      this.active++;
      this.emit("status", { i, status: "loading" });
      let timer = null;
      const arm = () => {
        this.timers.clearTimeout(timer);
        if (this.stallMs && st.tries < urls.length - 1) timer = this.timers.setTimeout(() => img.onerror(), this.stallMs);
      };
      const done2 = (status) => {
        this.timers.clearTimeout(timer);
        this.active--;
        st.status = status;
        this.emit("status", { i, status });
        this.pump();
      };
      img.onload = () => done2("ok");
      img.onerror = () => {
        st.tries++;
        if (st.tries < urls.length) {
          img.src = urls[st.tries];
          arm();
        } else done2("error");
      };
      st.tries = 0;
      img.src = urls[0];
      arm();
    }
    /** Try a failed page again from its first URL. */
    retry(i) {
      const st = this.state[i];
      if (st?.status !== "error") return;
      st.status = "idle";
      this.start(i);
    }
    status(i) {
      return this.state[i]?.status || "idle";
    }
    image(i) {
      return this.state[i]?.img || null;
    }
    /** The preload window after page `cur`: { loaded, failed, total }. */
    ahead(cur = this.cur) {
      let loaded = 0;
      let failed = 0;
      let total = 0;
      for (let i = cur + 1; i <= Math.min(this.pages.length - 1, cur + this.preload); i++) {
        total++;
        const s = this.state[i].status;
        if (s === "ok") loaded++;
        else if (s === "error") failed++;
      }
      return { loaded, failed, total };
    }
    stop() {
      this.stopped = true;
    }
  };

  // src/view/reader.js
  var BARS_IDLE_MS = 2e3;
  var BARS_IDLE_TOUCH_MS = 4e3;
  var CURSOR_IDLE_MS = 2e3;
  var EDGE_TOP_PX = 90;
  var EDGE_BOTTOM_PX = 120;
  var SWIPE_PX = 50;
  var GRID_SWIPE_ZONE_PX = 90;
  var GRID_SWIPE_PX = 70;
  var SCROLL_SHOW_PX = 40;
  var DECODE_WAIT_MS = 400;
  var DEFAULT_RATIO = 1.414;
  var FITS = ["width", "height", "original"];
  var FIT_LABEL = { width: "Fit width", height: "Fit height", original: "Original" };
  var ReaderView = class {
    /** c: the controller (state: data, cur, mode, fit, dir, fav; actions: go, step, …). */
    constructor(c) {
      this.c = c;
      this.root = createRoot("reader");
      this.root.host.style.cssText = "position:fixed;inset:0;z-index:2147482000;margin:0;";
      this.slots = [];
      this.segs = [];
      this.decodes = /* @__PURE__ */ new WeakMap();
      this.singleToken = 0;
      this.build();
    }
    mount() {
      document.documentElement.append(this.root.host);
      this.render();
      this.poke();
      this.focusStage();
    }
    destroy() {
      clearTimeout(this.idleTimer);
      clearTimeout(this.cursorTimer);
      this.io?.disconnect();
      this.root.host.remove();
    }
    // ---------- build ----------
    build() {
      const c = this.c;
      const n = c.data.pages.length;
      const btn = (text, title, onclick, cls = "") => h("button", { class: `btn ${cls}`, text, title, onclick });
      this.pageInput = h("input", {
        class: "num r-num",
        type: "number",
        min: "1",
        max: String(n),
        title: "Go to page",
        onchange: (e) => c.go(Number(e.target.value) - 1),
        onkeydown: (e) => e.key === "Enter" && this.focusStage()
      });
      this.heart = h("button", { class: "btn icon r-heart", hidden: true, onclick: () => c.toggleFav() });
      this.top = h(
        "div",
        { class: "r-bar r-top" },
        h("a", { class: "btn", href: c.data.gallery, title: "Back to the gallery (b)", text: "← Gallery" }),
        h("div", { class: "r-title", title: c.data.title, text: c.data.title }),
        this.heart,
        h("span", { class: "r-pos" }, this.pageInput, h("span", { class: "stats", text: ` / ${n}` })),
        btn("⚙", "Settings (s)", () => c.app.openSettings(), "icon")
      );
      this.navFirst = btn("«", "", () => c.edge(-1), "icon");
      this.navPrev = btn("‹", "", () => c.side(-1), "icon");
      this.navNext = btn("›", "", () => c.side(1), "icon");
      this.navLast = btn("»", "", () => c.edge(1), "icon");
      this.slider = h("input", { class: "r-slider", type: "range", min: "1", max: String(n), oninput: (e) => c.go(Number(e.target.value) - 1) });
      this.track = h("div", { class: "r-track", title: "Loaded pages" });
      for (let i = 0; i < n; i++) this.segs.push(this.track.appendChild(h("i")));
      this.chip = h("span", { class: "r-chip", title: "Pages loaded ahead" });
      this.modeBtn = btn("", "Single page / strip (m)", () => c.setMode(c.mode === "single" ? "strip" : "single"));
      this.fitBtn = btn("", "Fit (f)", () => c.setFit(FITS[(FITS.indexOf(c.fitNow()) + 1) % FITS.length]));
      this.dirBtn = btn("", "Reading direction", () => c.setDir(c.dir === "rtl" ? "ltr" : "rtl"));
      this.bottom = h(
        "div",
        { class: "r-bar r-bottom" },
        h("div", { class: "r-nav" }, this.navFirst, this.navPrev, h("div", { class: "r-slide" }, this.slider, this.track), this.navNext, this.navLast),
        this.chip,
        h("div", { class: "r-opts" }, this.modeBtn, this.fitBtn, this.dirBtn, btn("▦", "Page grid (g)", () => this.toggleGrid(), "icon"))
      );
      this.edgeLine = h("div", { class: "r-edge" });
      this.miniPos = h("div", { class: "r-mini r-mini-top" });
      this.miniChip = h("div", { class: "r-mini r-mini-bottom" });
      this.stage = h("div", { class: "r-stage", tabindex: "-1", onclick: (e) => this.onStageClick(e) });
      this.stage.addEventListener("scroll", () => this.onScroll(), { passive: true });
      this.grid = h("div", { class: "r-grid", hidden: true, onclick: (e) => e.target === this.grid && this.toggleGrid(false) });
      this.el = h("div", { class: "reader" }, this.stage, this.top, this.bottom, this.edgeLine, this.miniPos, this.miniChip, this.grid);
      for (const bar of [this.top, this.bottom]) {
        bar.addEventListener("mouseenter", () => this.overBars = true);
        bar.addEventListener("mouseleave", () => this.overBars = false);
      }
      this.el.addEventListener("mousemove", (e) => this.onMouseMove(e));
      this.el.addEventListener("mousedown", (e) => {
        if (!e.composedPath().some((el) => el instanceof HTMLElement && (el.tabIndex >= 0 || el === this.stage))) setTimeout(() => this.focusStage());
      });
      this.el.addEventListener("touchstart", (e) => this.onTouchStart(e), { passive: true });
      this.el.addEventListener("touchmove", (e) => this.onTouchMove(e), { passive: true });
      this.el.addEventListener("touchend", (e) => this.onTouchEnd(e), { passive: true });
      this.el.addEventListener("touchcancel", () => this.onTouchCancel(), { passive: true });
      this.root.body.append(this.el);
    }
    // ---------- bars ----------
    onMouseMove(e) {
      if (performance.now() - (this.touchAt || -1e9) < 800) return;
      this.touchMode = false;
      this.el.classList.remove("still");
      clearTimeout(this.cursorTimer);
      this.cursorTimer = setTimeout(() => this.el.classList.add("still"), CURSOR_IDLE_MS);
      const h2 = this.el.clientHeight;
      if (e.clientY <= EDGE_TOP_PX || e.clientY >= h2 - EDGE_BOTTOM_PX || this.overBars) this.poke();
    }
    /** Show the bars, and hide them again after a while without input. */
    poke() {
      this.el.classList.remove("idle");
      clearTimeout(this.idleTimer);
      this.idleTimer = setTimeout(() => {
        if (this.overBars || this.holdingBar || !this.grid.hidden || this.root.shadow.activeElement === this.pageInput) return this.poke();
        this.el.classList.add("idle");
      }, this.touchMode ? BARS_IDLE_TOUCH_MS : BARS_IDLE_MS);
    }
    toggleBars() {
      if (this.el.classList.contains("idle")) this.poke();
      else {
        clearTimeout(this.idleTimer);
        this.el.classList.add("idle");
      }
    }
    focusStage() {
      this.stage.focus({ preventScroll: true });
    }
    // ---------- touch ----------
    /** The page is pinch-zoomed in: swipes and side taps are for panning then. */
    zoomed() {
      return (window.visualViewport?.scale || 1) > 1.05;
    }
    onTouchStart(e) {
      this.touchAt = performance.now();
      this.touchMode = true;
      const path = e.composedPath();
      this.holdingBar = path.includes(this.top) || path.includes(this.bottom);
      if (e.touches.length !== 1) {
        this.gesture = null;
        return;
      }
      const t = e.touches[0];
      const where = path.includes(this.grid) ? "grid" : path.includes(this.stage) ? "stage" : null;
      const s = this.stage;
      this.gesture = where && {
        where,
        x: t.clientX,
        y: t.clientY,
        dx: 0,
        dy: 0,
        // Swipes turn only once the page can't scroll further that way.
        left: s.scrollLeft <= 1,
        right: s.scrollLeft >= s.scrollWidth - s.clientWidth - 1,
        bottom: s.scrollTop >= s.scrollHeight - s.clientHeight - 1,
        gridTop: this.grid.scrollTop <= 0
      };
    }
    onTouchMove(e) {
      const g = this.gesture;
      if (!g) return;
      if (e.touches.length !== 1) return void (this.gesture = null);
      g.dx = e.touches[0].clientX - g.x;
      g.dy = e.touches[0].clientY - g.y;
    }
    onTouchEnd(e) {
      this.touchAt = performance.now();
      if (this.holdingBar && !e.touches.length) {
        this.holdingBar = false;
        this.poke();
      }
      const g = this.gesture;
      this.gesture = null;
      if (!g || e.touches.length || this.zoomed()) return;
      const { dx, dy } = g;
      const sideways = Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5;
      const vertical = Math.abs(dy) >= GRID_SWIPE_PX && Math.abs(dy) > Math.abs(dx) * 1.5;
      if (g.where === "grid") {
        if (vertical && dy > 0 && g.gridTop) this.toggleGrid(false);
        return;
      }
      if (sideways && (dx < 0 ? g.right : g.left)) {
        this.swipedAt = performance.now();
        this.c.side(dx < 0 ? 1 : -1);
      } else if (vertical && dy < 0 && g.bottom && g.y >= this.el.clientHeight - GRID_SWIPE_ZONE_PX) {
        this.swipedAt = performance.now();
        this.toggleGrid(true);
      }
    }
    onTouchCancel() {
      this.gesture = null;
      this.holdingBar = false;
    }
    /** Strip on a touch screen: bars hide while reading down, come back on a scroll up. */
    scrollBars() {
      const top = this.stage.scrollTop;
      const last = this.lastTop ?? top;
      this.lastTop = top;
      if (!this.touchMode || this.scrolling || this.c.mode !== "strip") return;
      const d = top - last;
      if (d > 0) {
        this.upBy = 0;
        if (d > 4 && !this.el.classList.contains("idle") && !this.holdingBar) {
          clearTimeout(this.idleTimer);
          this.el.classList.add("idle");
        }
      } else if (d < 0) {
        this.upBy = (this.upBy || 0) - d;
        if (this.upBy >= SCROLL_SHOW_PX) {
          this.upBy = 0;
          this.poke();
        }
      }
    }
    // ---------- render ----------
    /** Everything that depends on mode / fit / direction. */
    render() {
      const c = this.c;
      this.el.dataset.mode = c.mode;
      this.el.dataset.fit = c.fitNow();
      this.el.dataset.dir = c.dir;
      this.modeBtn.textContent = c.mode === "single" ? "Single" : "Strip";
      this.fitBtn.textContent = FIT_LABEL[c.fitNow()];
      this.dirBtn.textContent = c.dir === "rtl" ? "RTL" : "LTR";
      this.dirBtn.title = c.dir === "rtl" ? "Right to left: click to read left to right" : "Left to right: click to read right to left";
      const rtl = c.dir === "rtl";
      this.slider.dir = rtl ? "rtl" : "ltr";
      this.track.dir = rtl ? "rtl" : "ltr";
      this.navFirst.title = rtl ? "Last page (End)" : "First page (Home)";
      this.navLast.title = rtl ? "First page (Home)" : "Last page (End)";
      this.navPrev.title = rtl ? "Next page" : "Previous page";
      this.navNext.title = rtl ? "Previous page" : "Next page";
      this.buildStage();
      this.renderPos();
      this.renderFav();
      for (let i = 0; i < this.segs.length; i++) this.renderSeg(i);
      this.renderChip();
    }
    buildStage() {
      const c = this.c;
      this.io?.disconnect();
      clear(this.stage);
      this.slots = [];
      if (c.mode === "single") {
        this.single = h("div", { class: "r-page" });
        this.stage.append(this.single);
        this.renderSingle();
        return;
      }
      const strip = h("div", { class: "r-strip" });
      this.io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) if (e.isIntersecting) c.loader.want(Number(e.target.dataset.i));
        },
        { root: this.stage, rootMargin: "100% 0px" }
      );
      c.data.pages.forEach((p, i) => {
        const slot = h("div", { class: "r-slot", dataset: { i: String(i) } }, h("span", { class: "r-num-label", text: String(i + 1) }));
        this.sizeSlot(slot, p);
        this.slots.push(slot);
        strip.append(slot);
        this.io.observe(slot);
        this.fillSlot(i);
      });
      this.stage.append(strip);
      requestAnimationFrame(() => this.scrollToSlot(c.cur));
    }
    sizeSlot(slot, p) {
      slot.style.aspectRatio = p.w && p.h ? `${p.w} / ${p.h}` : `1 / ${DEFAULT_RATIO}`;
      if (p.w) slot.style.setProperty("--w", `${p.w}px`);
    }
    /** Put page i's image (and its loading / error state) in its strip slot. */
    fillSlot(i) {
      const slot = this.slots[i];
      if (!slot) return;
      const img = this.c.loader.image(i);
      if (img && img.parentNode !== slot) slot.append(img);
      slot.dataset.status = this.c.loader.status(i);
      slot.querySelector(".r-fail")?.remove();
      if (slot.dataset.status === "error") slot.append(this.failBox(i));
    }
    /** Decode an image ahead of drawing it; the same promise for each image. */
    decode(img) {
      let p = this.decodes.get(img);
      if (!p) {
        p = img.decode ? img.decode().catch(() => {
        }) : Promise.resolve();
        this.decodes.set(img, p);
      }
      return p;
    }
    /** Decode the pages next to the current one, so turning to them doesn't flash. */
    decodeNear() {
      const c = this.c;
      if (c.mode !== "single") return;
      for (const i of [c.cur + 1, c.cur - 1]) {
        const img = c.loader.image(i);
        if (img && c.loader.status(i) === "ok") this.decode(img);
      }
    }
    renderSingle(resetScroll = false) {
      if (!this.single) return;
      const c = this.c;
      const token = ++this.singleToken;
      const img = c.loader.image(c.cur);
      const shown = this.single.querySelector(":scope > img");
      if (img && shown && shown !== img && c.loader.status(c.cur) === "ok") {
        const wait = new Promise((r) => setTimeout(r, DECODE_WAIT_MS));
        Promise.race([this.decode(img), wait]).then(() => token === this.singleToken && this.fillSingle(resetScroll));
        return;
      }
      this.fillSingle(resetScroll);
    }
    fillSingle(resetScroll) {
      const c = this.c;
      clear(this.single);
      const i = c.cur;
      const img = c.loader.image(i);
      const status = c.loader.status(i);
      this.single.dataset.status = status;
      if (img) this.single.append(img);
      if (status === "loading") this.single.append(h("div", { class: "r-wait", text: `Loading page ${i + 1}…` }));
      if (status === "error") this.single.append(this.failBox(i));
      if (resetScroll) {
        this.stage.scrollTop = 0;
        this.stage.scrollLeft = c.dir === "rtl" ? this.stage.scrollWidth : 0;
      }
    }
    failBox(i) {
      return h(
        "div",
        { class: "r-fail" },
        h("div", { text: `Page ${i + 1} didn't load.` }),
        h("button", {
          class: "btn primary",
          text: "Retry",
          onclick: (e) => {
            e.stopPropagation();
            this.c.loader.retry(i);
          }
        })
      );
    }
    renderPos() {
      const c = this.c;
      if (this.root.shadow.activeElement !== this.pageInput) this.pageInput.value = String(c.cur + 1);
      this.slider.value = String(c.cur + 1);
      this.miniPos.textContent = `${c.cur + 1} / ${c.data.pages.length}`;
      this.renderChip();
      this.markGrid();
    }
    renderFav() {
      const { fav, favBusy, favAvailable } = this.c;
      this.heart.hidden = !favAvailable;
      this.heart.textContent = fav ? "♥" : "♡";
      this.heart.classList.toggle("on", !!fav);
      this.heart.classList.toggle("busy", !!favBusy);
      this.heart.disabled = !!favBusy;
      this.heart.title = favBusy ? "Saving…" : fav ? "In your favorites: click to remove" : "Add to favorites";
    }
    renderSeg(i) {
      const s = this.c.loader.status(i);
      this.segs[i].className = s === "ok" ? "ok" : s === "loading" ? "load" : s === "error" ? "err" : "";
    }
    renderChip() {
      const { loaded, failed, total } = this.c.loader.ahead(this.c.cur);
      const done2 = loaded === total;
      this.chip.textContent = total ? `▾ ${loaded}/${total}${failed ? ` · ${failed}!` : ""}` : "▾ end";
      this.chip.className = `r-chip${done2 ? " done" : ""}${failed ? " bad" : ""}`;
      this.chip.title = total ? `${loaded} of the next ${total} pages loaded${failed ? `, ${failed} failed` : ""}` : "Last page";
      this.miniChip.textContent = this.chip.textContent;
      this.miniChip.className = `r-mini r-mini-bottom${done2 ? " done" : ""}${failed ? " bad" : ""}`;
      const pct = total ? loaded / total * 100 : 100;
      this.edgeLine.style.setProperty("--p", `${pct}%`);
      this.edgeLine.classList.toggle("done", done2);
    }
    /** A page's load state changed. */
    onStatus(i) {
      this.renderSeg(i);
      this.renderChip();
      const p = this.c.data.pages[i];
      const img = this.c.loader.image(i);
      if (img?.naturalWidth && !p.w) {
        p.w = img.naturalWidth;
        p.h = img.naturalHeight;
        const slot = this.slots[i];
        if (slot) {
          const before = slot.offsetHeight;
          this.sizeSlot(slot, p);
          if (slot.offsetTop < this.stage.scrollTop) this.stage.scrollTop += slot.offsetHeight - before;
        }
      }
      if (this.c.mode === "single" && i === this.c.cur) this.renderSingle();
      if (this.c.mode === "single" && Math.abs(i - this.c.cur) === 1) this.decodeNear();
      if (this.c.mode === "strip") this.fillSlot(i);
      this.gridThumb(i);
    }
    // ---------- continue where you stopped ----------
    offerResume(i) {
      this.dropResume();
      this.resume = h(
        "div",
        { class: "r-resume" },
        h("button", {
          class: "btn primary",
          text: `Continue at page ${i + 1}`,
          onclick: (e) => {
            e.stopPropagation();
            this.c.go(i);
          }
        }),
        h("button", {
          class: "btn icon",
          text: "×",
          title: "Start from page 1",
          onclick: (e) => {
            e.stopPropagation();
            this.dropResume();
            this.c.resumePending = false;
            this.c.saveProgress();
          }
        })
      );
      this.el.append(this.resume);
      this.resumeTimer = setTimeout(() => this.dropResume(), 15e3);
    }
    dropResume() {
      clearTimeout(this.resumeTimer);
      this.resume?.remove();
      this.resume = null;
    }
    // ---------- moving ----------
    /** The controller moved to page cur. fromScroll: the strip scrolled there itself. */
    showPage(fromScroll = false) {
      const c = this.c;
      if (c.mode === "single") {
        this.renderSingle(true);
        this.decodeNear();
      } else if (!fromScroll) this.scrollToSlot(c.cur);
      this.renderPos();
    }
    scrollToSlot(i) {
      const slot = this.slots[i];
      if (!slot) return;
      this.scrolling = true;
      this.stage.scrollTop = slot.offsetTop;
      requestAnimationFrame(() => this.scrolling = false);
    }
    /** Strip: the page at the middle of the screen is the current one. */
    onScroll() {
      this.scrollBars();
      if (this.c.mode !== "strip" || this.scrolling || this.scrollRaf) return;
      this.scrollRaf = requestAnimationFrame(() => {
        this.scrollRaf = 0;
        const mid = this.stage.scrollTop + this.stage.clientHeight / 2;
        let lo = 0;
        let hi = this.slots.length - 1;
        while (lo < hi) {
          const m = lo + hi + 1 >> 1;
          if (this.slots[m].offsetTop <= mid) lo = m;
          else hi = m - 1;
        }
        if (lo !== this.c.cur) this.c.go(lo, { fromScroll: true });
      });
    }
    /** Scroll the stage by a screen; false if it was already at that end. */
    scrollScreen(dir) {
      const s = this.stage;
      const before = s.scrollTop;
      const max = s.scrollHeight - s.clientHeight;
      if (dir > 0 && before >= max - 2 || dir < 0 && before <= 2) return false;
      s.scrollTop = before + dir * s.clientHeight * 0.9;
      return true;
    }
    onStageClick(e) {
      if (e.composedPath().some((el) => el instanceof HTMLElement && /^(BUTTON|A|INPUT)$/.test(el.tagName))) return;
      if (performance.now() - (this.swipedAt || -1e9) < 300) return;
      if (this.zoomed() && this.touchMode) return this.toggleBars();
      if (this.c.mode !== "single") return this.toggleBars();
      const x = e.clientX / this.stage.clientWidth;
      if (x < 1 / 3) this.c.side(-1);
      else if (x > 2 / 3) this.c.side(1);
      else this.toggleBars();
    }
    // ---------- page grid ----------
    toggleGrid(show = this.grid.hidden) {
      if (show && !this.grid.firstChild) this.buildGrid();
      this.grid.hidden = !show;
      if (!show) this.focusStage();
      if (show) {
        this.markGrid();
        this.gridItems[this.c.cur]?.scrollIntoView({ block: "center" });
      }
      this.poke();
    }
    buildGrid() {
      const c = this.c;
      this.gridItems = c.data.pages.map((p, i) => {
        const img = h("img", { loading: "lazy", decoding: "async", alt: "", src: p.thumb || p.src });
        if (!p.thumb && p.alts?.length) img.addEventListener("error", () => img.src !== p.alts[0] && (img.src = p.alts[0]), { once: true });
        return h(
          "a",
          {
            class: "r-thumb",
            href: p.href,
            dataset: { i: String(i) },
            onclick: (e) => {
              e.preventDefault();
              this.toggleGrid(false);
              c.go(i);
            }
          },
          img,
          h("span", { text: String(i + 1) })
        );
      });
      this.grid.append(h("div", { class: "r-grid-in" }, this.gridItems));
      this.gridItems.forEach((_, i) => this.gridThumb(i));
    }
    gridThumb(i) {
      this.gridItems?.[i]?.classList.toggle("ok", this.c.loader.status(i) === "ok");
    }
    markGrid() {
      if (!this.gridItems || this.grid.hidden) return;
      this.gridItems.forEach((a, i) => a.classList.toggle("cur", i === this.c.cur));
    }
  };

  // src/features/reader.js
  function fetchedUrl(src) {
    try {
      const path = new URL(src).pathname;
      const hit = performance.getEntriesByType("resource").find((e) => e.initiatorType === "img" && new URL(e.name).pathname === path);
      return hit ? hit.name : null;
    } catch {
      return null;
    }
  }
  var FIXED = /* @__PURE__ */ new Set([" ", "PageDown", "PageUp", "Home", "End", "Escape", "ArrowUp", "ArrowDown"]);
  var ReaderController = class {
    constructor(app, route) {
      this.app = app;
      this.route = route;
      this.site = app.site;
      this.dead = false;
    }
    /** Load the page list and show the reader. False if this page has no reader for us. */
    async mount() {
      const { site: site2, route, app } = this;
      let data;
      try {
        data = await site2.reader.load(app, route);
      } catch (e) {
        if (this.dead) return false;
        log.warn("reader load failed", e);
        app.fallback(`couldn't read the pages (${e.message || e}).`);
        return false;
      }
      if (this.dead || !data?.pages?.length) return false;
      this.data = data;
      this.mode = settings.get("readerMode") === "strip" ? "strip" : "single";
      this.dir = this.dirSetting();
      this.cur = this.indexFromRoute(route);
      this.loader = new PageLoader(data.pages, {
        preload: Math.max(0, Number(settings.get("readerPreload")) || 0),
        known: fetchedUrl,
        stallMs: site2.reader.stallMs || 0,
        makeImage: () => {
          const img = document.createElement("img");
          img.decoding = "async";
          img.alt = "";
          return img;
        }
      });
      this.loader.on("status", ({ i }) => this.view?.onStatus(i));
      this.favAvailable = !!(site2.favorites?.set && site2.favorites.available?.());
      this.fav = app.favIds ? app.favIds.has(String(route.galleryId)) : false;
      this.offFavs = app.events.on("favs", () => {
        if (this.favBusy || !app.favIds) return;
        this.fav = app.favIds.has(String(route.galleryId));
        this.view?.renderFav();
      });
      if (!app.favIds && this.favAvailable && site2.favorites.check) {
        site2.favorites.check(app, route.galleryId).then((on) => {
          if (on == null || this.dead || this.favBusy) return;
          this.fav = !!on;
          this.view?.renderFav();
        }).catch(() => {
        });
      }
      const remember = settings.get("readerRemember");
      const last = remember ? (await app.reading?.load(), app.reading?.get(route.galleryId)) : null;
      if (this.dead) return false;
      document.documentElement.setAttribute("data-hqol-reader", "");
      this.view = new ReaderView(this);
      this.view.mount();
      this.loader.focus(this.cur);
      const n = data.pages.length;
      if (last && this.cur === 0 && last.page > 1 && last.page < n) {
        this.resumePending = true;
        this.view.offerResume(last.page - 1);
      } else this.saveProgress();
      this.onHide = () => this.saveProgress(true);
      addEventListener("pagehide", this.onHide);
      this.onKey = (e) => this.key(e);
      window.addEventListener("keydown", this.onKey, true);
      this.offSettings = settings.on("change", ({ key }) => {
        if (key === "readerDir" || key === "*") {
          this.dir = this.dirSetting();
          this.view.render();
        } else if (key === "readerMode" || key === "readerFit") {
          this.mode = settings.get("readerMode") === "strip" ? "strip" : "single";
          this.view.render();
        } else if (key === "readerPreload") {
          this.loader.preload = Math.max(0, Number(settings.get("readerPreload")) || 0);
          this.loader.pump();
          this.view.render();
        }
      });
      return true;
    }
    destroy() {
      if (this.data && !this.dead) this.saveProgress(true);
      if (this.onHide) removeEventListener("pagehide", this.onHide);
      clearTimeout(this.saveTimer);
      this.dead = true;
      this.loader?.stop();
      this.view?.destroy();
      this.offFavs?.();
      this.offSettings?.();
      if (this.onKey) window.removeEventListener("keydown", this.onKey, true);
      document.documentElement.removeAttribute("data-hqol-reader");
    }
    dirSetting() {
      const s = settings.get("readerDir");
      return s === "ltr" || s === "rtl" ? s : this.data.dir || "ltr";
    }
    /** The route's page number -> index (hentainexus labels pages "001"). */
    indexFromRoute(route) {
      const pages = this.data.pages;
      const href = location.pathname.replace(/\/+$/, "");
      const byHref = pages.findIndex((p) => p.href.replace(/\/+$/, "") === href);
      if (byHref >= 0) return byHref;
      return Math.max(0, Math.min(pages.length - 1, (route.page || 1) - 1));
    }
    fitNow() {
      const f = settings.get("readerFit");
      if (f === "width" || f === "height" || f === "original") return f;
      return this.mode === "strip" ? "width" : "height";
    }
    // ---------- actions ----------
    go(i, { fromScroll = false } = {}) {
      i = Math.max(0, Math.min(this.data.pages.length - 1, Math.round(i)));
      if (Number.isNaN(i)) return;
      if (i === this.cur) {
        this.view.renderPos();
        return;
      }
      this.cur = i;
      this.loader.focus(i);
      this.view.showPage(fromScroll);
      this.view.dropResume();
      this.resumePending = false;
      this.syncUrl();
      this.saveProgress();
    }
    /** Remember the current page (after a short pause, or now). */
    saveProgress(now = false) {
      if (!settings.get("readerRemember") || !this.app.reading || this.resumePending) return;
      clearTimeout(this.saveTimer);
      const write = () => this.app.reading.set(String(this.route.galleryId), this.cur + 1, this.data.pages.length);
      if (now) write();
      else this.saveTimer = setTimeout(write, 800);
    }
    /** Forward (+1) or back (-1) in reading order. */
    step(d) {
      this.go(this.cur + d);
    }
    /** A turn toward the left (-1) or right (+1) side of the screen: depends on direction. */
    side(d) {
      this.step(this.dir === "rtl" ? -d : d);
    }
    /** The left (-1) or right (+1) end of the nav row. */
    edge(d) {
      const toEnd = this.dir === "rtl" ? d < 0 : d > 0;
      this.go(toEnd ? this.data.pages.length - 1 : 0);
    }
    setMode(m) {
      settings.set("readerMode", m);
    }
    setFit(f) {
      settings.set("readerFit", f);
    }
    setDir(d) {
      settings.set("readerDir", d);
    }
    /** Put the site's own URL for this page in the address bar (replace, not push). */
    syncUrl() {
      const href = this.data.pages[this.cur]?.href;
      if (!href) return;
      const url = new URL(href, location.href);
      if (url.pathname === location.pathname) return;
      this.app.expectRoute = url.pathname + url.search;
      try {
        history.replaceState(history.state, "", url.pathname + url.search);
      } catch (e) {
        log.debug("replaceState failed", e);
      }
    }
    async toggleFav() {
      if (this.favBusy || !this.favAvailable) return;
      const want = !this.fav;
      this.favBusy = true;
      this.view.renderFav();
      try {
        const on = await this.app.setFavorite(String(this.route.galleryId), want);
        this.fav = on;
        toast(on ? "Added to favorites" : "Removed from favorites");
      } catch (e) {
        log.warn("favorite failed", e);
        toast(`Favorite not saved: ${e.message || e}`, { bad: true });
      } finally {
        this.favBusy = false;
        if (!this.dead) this.view.renderFav();
      }
    }
    // ---------- keys ----------
    key(e) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      if (document.querySelector('hqol-root[data-kind="dialog"]')) return;
      const path = e.composedPath();
      if (path.some((el) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)))) return;
      const keys = settings.get("shortcuts") ? settings.get("keys") : {};
      const is = (action) => keys[action] && keys[action].toLowerCase() === e.key.toLowerCase();
      const v = this.view;
      const strip = this.mode === "strip";
      let handled = true;
      if (e.key === "Escape") {
        if (!v.grid.hidden) v.toggleGrid(false);
        else location.assign(this.data.gallery);
      } else if (is("next") || e.key === "ArrowRight") this.side(1);
      else if (is("prev") || e.key === "ArrowLeft") this.side(-1);
      else if (e.key === " " || e.key === "PageDown") {
        if (!v.scrollScreen(e.shiftKey && e.key === " " ? -1 : 1) && !strip) this.step(e.shiftKey && e.key === " " ? -1 : 1);
      } else if (e.key === "PageUp") {
        if (!v.scrollScreen(-1) && !strip) this.step(-1);
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        v.stage.scrollTop += (e.key === "ArrowDown" ? 1 : -1) * 80;
      } else if (e.key === "Home") this.go(0);
      else if (e.key === "End") this.go(this.data.pages.length - 1);
      else if (is("readerMode")) this.setMode(strip ? "single" : "strip");
      else if (is("readerFit")) {
        const fits = ["width", "height", "original"];
        this.setFit(fits[(fits.indexOf(this.fitNow()) + 1) % fits.length]);
      } else if (is("readerGrid")) v.toggleGrid();
      else if (is("readerBack")) location.assign(this.data.gallery);
      else if (is("view")) this.app.toggleView();
      else if (is("settings")) this.app.openSettings();
      else handled = false;
      e.stopImmediatePropagation();
      if (handled || FIXED.has(e.key)) e.preventDefault();
    }
  };

  // src/features/shortcuts.js
  function initShortcuts(app) {
    document.addEventListener("keydown", (e) => {
      if (!settings.get("shortcuts") || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const path = e.composedPath();
      if (path.some((el) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)))) return;
      const page = app.page;
      const main = page?.primary;
      const keys = settings.get("keys");
      const action = Object.keys(keys).find((a) => keys[a] && keys[a].toLowerCase() === e.key.toLowerCase());
      let handled = true;
      if (action === "view") app.toggleView();
      else if (action === "settings") app.openSettings();
      else if (!main || !action) handled = false;
      else if (action === "all" || action === "only") {
        app.filter.setMode(action);
        settings.set("mode", action);
      } else if (action === "hideMode") app.toggleHideMode();
      else if (action === "panel") main.view.togglePanel();
      else if (action === "authors") main.view.togglePanel(void 0, "authors");
      else if (action === "load") main.loadMore(1);
      else if ((action === "next" || action === "prev") && main.area.paginate && app.site.pageHref) {
        const s = main.store;
        const n = action === "next" ? s.pageLoaded + 1 : s.pageFirst - 1;
        if (n >= 1 && n <= s.pageMax) location.assign(app.site.pageHref(location, n));
      } else handled = false;
      if (handled) e.preventDefault();
    });
  }

  // src/app.js
  var ROUTE_POLL_MS = 400;
  function exposeDebugHandle(app) {
    try {
      if (settings.get("debug")) pageWindow.hqol = app;
      else if (pageWindow.hqol === app) delete pageWindow.hqol;
    } catch {
    }
  }
  function start(site2, { version, build }) {
    installHooks();
    setChallengeCheck((text) => !!site2.isChallenge?.(text));
    setDebug(settings.get("debug"));
    const app = {
      site: site2,
      version,
      build,
      cache: new Cache(site2.id),
      galleries: new GalleryDB(site2.id),
      reading: new ReadDB(site2.id),
      queue: new Queue({ ...site2.queue, delay: (site2.queue?.delay ?? 300) + (settings.get("queueDelay") || 0), pace: new SharedPace(site2.id) }),
      events: new Emitter(),
      favIds: null,
      page: null,
      filter: null,
      get location() {
        return location;
      }
    };
    app.ctx = app;
    addEventListener("pagehide", () => app.galleries.flush());
    if (site2.solveChallenge) {
      app.queue.onChallenge = (url) => {
        toast("Passing the site's bot check…", { ms: 2500 });
        return site2.solveChallenge(url);
      };
    }
    bind(app);
    initFavorites(app);
    app.openSettings = () => openSettings({ site: site2, ctx: app, onClose: () => app.remount() });
    app.toggleHideMode = () => {
      if (!app.filter) return;
      const m = app.filter.hideMode === "blur" ? "remove" : "blur";
      app.filter.setHideMode(m);
      settings.set("hideMode", m);
    };
    app.toggleView = () => {
      settings.set("enabled", !settings.get("enabled"));
      app.remount();
    };
    app.viewState = () => {
      const main = app.page?.primary;
      if (!main || !app.filter) return null;
      const f = app.filter.toJSON();
      const state = { m: f.mode, b: f.hideMode, t: f.marked, x: f.hidden, l: f.languages };
      if (main.store.pageLoaded > main.store.pageFirst) state.p = main.store.pageLoaded;
      return state;
    };
    app.saveView = () => {
      const state = app.viewState();
      if (!state) return;
      const f = app.filter.toJSON();
      writeView(state);
      settings.setSite(site2.id, "marked", f.marked);
      const seenKeys = (tags, authors) => [...tags.map((w) => w.name), ...authors.map((w) => authorKey(w.name))];
      settings.setSite(site2.id, "seenHighlights", seenKeys(app.filter.highlightTags, app.filter.highlightAuthors));
      settings.setSite(site2.id, "hidden", f.hidden);
      settings.setSite(site2.id, "seenHidden", seenKeys(app.filter.hiddenTags, app.filter.hiddenAuthors));
      settings.setSite(site2.id, "languages", f.languages);
    };
    app.fallback = (msg) => {
      toast(`HQoL: ${msg} Showing the site's view.`, { bad: true, ms: 6e3 });
      app.unmount();
      showFloatingToggle(app);
    };
    gmMenu("HQoL settings", () => app.openSettings());
    gmMenu("HQoL: switch view", () => app.toggleView());
    gmMenu("HQoL: copy link with current view", async () => {
      const url = linkWithView(app.viewState());
      if (await gmClipboard(url)) toast("Link copied: bookmark it to come back to this view");
      else prompt("Copy this link:", url);
    });
    settings.on("change", ({ key }) => {
      if (key === "debug" || key === "*") {
        setDebug(settings.get("debug"));
        exposeDebugHandle(app);
      }
      if (key === "queueDelay") app.queue.delay = (site2.queue?.delay ?? 300) + settings.get("queueDelay");
    });
    window.hqol = app;
    exposeDebugHandle(app);
    domReady().then(async () => {
      ensurePageStyle();
      await site2.ready?.();
      initShortcuts(app);
      app.liveDocument = document;
      app.remount({ keepPages: openedByHistory() });
      watchRoutes(app);
      setTimeout(() => {
        app.cache.prune();
        app.galleries.prune({ days: settings.get("galleryDays"), max: settings.get("galleryMax") });
        if (!app.page?.route.favoritesPage) app.loadFavorites?.();
      }, 4e3);
    });
    return app;
  }
  function routeKey() {
    return location.pathname + location.search;
  }
  function watchRoutes(app) {
    let last = routeKey();
    let popped = false;
    const check = () => {
      const k = routeKey();
      if (k === last) return;
      last = k;
      if (k === app.expectRoute) {
        app.expectRoute = null;
        return;
      }
      app.liveDocument = null;
      log.debug("route change", k, popped ? "(back/forward)" : "");
      app.remount({ keepPages: popped });
    };
    setInterval(check, ROUTE_POLL_MS);
    window.addEventListener("popstate", () => {
      popped = true;
      setTimeout(() => {
        check();
        popped = false;
      }, 0);
    });
  }
  function unmount(app) {
    app.queue.clear();
    app.page?.controllers.forEach((c) => c.destroy());
    app.page?.cleanup?.();
    app.page = null;
    app.floating?.remove();
    app.floating = null;
  }
  function remount(app, { keepPages = true } = {}) {
    unmount(app);
    ensurePageStyle();
    const { site: site2 } = app;
    const route = site2.route(location);
    log.debug("route", route.type, route);
    const restore = readView({ back: keepPages });
    const siteCfg = settings.site(site2.id);
    const lists = {
      highlightTags: cleanList(siteCfg.highlightTags || site2.highlightTags),
      highlightAuthors: cleanList(siteCfg.highlightAuthors || []),
      hiddenTags: cleanList(siteCfg.hiddenTags || siteHidden(site2)),
      hiddenAuthors: cleanList(siteCfg.hiddenAuthors || [])
    };
    const ticks = (saved, seenList, tagList, authorList) => {
      const entries = [...tagList.map((w) => [w.name, w]), ...authorList.map((w) => [authorKey(w.name), w])];
      const off = new Set(entries.filter(([, w]) => !w.enabled).map(([k]) => k));
      const seen = new Set(seenList || []);
      const fresh = entries.filter(([k, w]) => w.enabled && !seen.has(k)).map(([k]) => k);
      return [.../* @__PURE__ */ new Set([...saved, ...fresh])].filter((k) => !off.has(k));
    };
    app.filter = new FilterState({
      mode: restore?.m || settings.get("mode"),
      hideMode: restore?.b || settings.get("hideMode"),
      marked: ticks(restore?.t || siteCfg.marked || [], siteCfg.seenHighlights, lists.highlightTags, lists.highlightAuthors),
      hidden: ticks(restore?.x || siteCfg.hidden || [], siteCfg.seenHidden, lists.hiddenTags, lists.hiddenAuthors),
      languages: restore?.l || siteCfg.languages || [],
      highlightTags: activeList(lists.highlightTags),
      hiddenTags: activeList(lists.hiddenTags),
      highlightAuthors: activeList(lists.highlightAuthors),
      hiddenAuthors: activeList(lists.hiddenAuthors)
    });
    const page = { route, controllers: [], primary: null };
    app.page = page;
    if (route.type === "gallery") onGalleryPage(app, route);
    page.cleanup = site2.onPage?.(app, route) || null;
    if (route.type === "reader" && site2.reader) {
      mountReader(app, page, route);
      return;
    }
    if (!route.areas.length) return;
    if (!settings.get("enabled")) {
      showFloatingToggle(app);
      return;
    }
    const primaryKey = (route.areas.find((a) => a.key === "main") || route.areas[0]).key;
    for (const area of route.areas) {
      const isPrimary = area.key === primaryKey;
      const c = new AreaController(app, route, area, { primary: isPrimary, restore: isPrimary ? restore : null });
      page.controllers.push(c);
      if (isPrimary) page.primary = c;
      c.mount().then((ok) => {
        if (!ok && app.page === page) {
          page.controllers = page.controllers.filter((x) => x !== c);
          if (page.primary === c) page.primary = null;
        }
      });
    }
  }
  function mountReader(app, page, route) {
    const { site: site2 } = app;
    if (site2.reader.ready && !site2.reader.ready(document)) {
      log.debug("reader: the site's reader isn't there (bot check?)");
      return;
    }
    if (!settings.get("enabled")) {
      showFloatingToggle(app);
      return;
    }
    const c = new ReaderController(app, route);
    page.controllers.push(c);
    c.mount().then((ok) => {
      if (!ok && app.page === page) page.controllers = page.controllers.filter((x) => x !== c);
    });
  }
  function showFloatingToggle(app) {
    const route = app.page?.route;
    if (!route?.areas.length && !(route?.type === "reader" && app.site.reader)) return;
    const root2 = createRoot("floating");
    root2.host.style.cssText = "position:fixed;right:14px;bottom:14px;z-index:2147483000;";
    root2.body.append(
      h("button", { class: "btn primary", text: "HQoL view", title: "Switch to the HQoL view (v)", onclick: () => app.toggleView() })
    );
    document.documentElement.append(root2.host);
    app.floating = root2.host;
  }
  function bind(app) {
    app.remount = (opts) => remount(app, opts);
    app.unmount = () => unmount(app);
  }

  // src/main.js
  var VERSION = "1.4.1";
  var BUILD = "2026-12-30T06:08:56.035Z";
  var site = findSite(window.location);
  if (site) {
    console.info(`[hqol] v${VERSION} (${BUILD}) on ${site.id}`);
    start(site, { version: VERSION, build: BUILD });
  }
})();
