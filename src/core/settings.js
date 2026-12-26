// User settings, stored with GM_setValue (shared across tabs).
// Global values plus a per-site section: settings.sites[siteId].

import { gmGet, gmSet, gmListen } from "./env.js";
import { Emitter } from "./events.js";

const KEY = "settings";
// 2: cardSize "auto" (was "m" by default); 3: readerPreload 20 (was 30 by default);
// 4: modes all | only (were highlight | only | hide) + hideMode; keys all / hideMode;
// 5: sites[id].warningTags -> highlightTags, sort "warn-first" -> "highlight-first"
const SETTINGS_VERSION = 5;

export const DEFAULTS = {
  version: SETTINGS_VERSION,
  enabled: true, // use the HQoL view (false = site's own view)
  mode: "all", // all (highlight ticked tags) | only (only galleries with them)
  hideMode: "blur", // galleries with a hidden tag: blur | remove
  cardSize: "auto", // auto (small on narrow screens, else medium) | s | m | l
  theme: "auto", // auto | dark | light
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
    hideMode: "x", // blur / remove hidden galleries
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
    readerBack: "b",
  },
  readerMode: "single", // single | strip
  readerFit: "auto", // auto (height for single, width for strip) | width | height | original
  readerDir: "auto", // auto (the site's) | ltr | rtl
  readerPreload: 20, // pages loaded ahead
  readerRemember: true, // keep the last page read per gallery (continue, "12/42" on cards)
  sort: "default", // default | pages-asc | pages-desc | highlight-first | fav-first | favs-desc (sites with favorite counts)
  galleryDays: 30, // forget gallery info not seen for this many days
  galleryMax: 20000, // per site; least recently seen go first
  queueDelay: 0, // extra ms between requests (added to the site default)
  debug: false,
  sites: {},
};

export const SITE_DEFAULTS = {
  highlightTags: null, // null = use the adapter's defaults; else [{name, code}]
  hiddenTags: null, // null = the adapter's hiddenTags, else defaultHidden(); same entries as highlightTags
  highlightAuthors: null, // authors (artist / group / circle names) to highlight; no defaults
  hiddenAuthors: null, // authors to hide; no defaults
  marked: null, // ticked keys (tag names, tagKeys, authorKeys); null = the highlight lists
  hidden: null, // hidden keys, the same way; null = the hide lists
  seenHidden: null, // hide list keys when `hidden` was saved: newer ones start hidden
  seenHighlights: null, // highlight list keys when `marked` was saved: newer ones start ticked
  languages: [], // [] = all
};

function merge(base, over) {
  const out = { ...base };
  for (const [k, v] of Object.entries(over || {})) {
    if (v && typeof v === "object" && !Array.isArray(v) && base[k] && typeof base[k] === "object") out[k] = merge(base[k], v);
    else if (v !== undefined) out[k] = v;
  }
  return out;
}

/**
 * Stored settings over the defaults. Settings and shortcut keys that no
 * longer exist (e.g. cacheDays, replaced by galleryDays; autoRemove and the
 * "remove" key) are dropped, and leave storage at the next save.
 */
export function fromStored(stored) {
  const from = stored?.version || 1;
  // v4 renamed the mode keys: carry a changed key over before old names are dropped.
  if (from < 4 && stored?.keys) {
    const { highlight, hide, ...keys } = stored.keys;
    stored = { ...stored, keys: { ...keys, ...(highlight !== undefined && { all: highlight }), ...(hide !== undefined && { hideMode: hide }) } };
  }
  const data = merge(DEFAULTS, stored || {});
  for (const k of Object.keys(data)) if (!(k in DEFAULTS)) delete data[k];
  for (const k of Object.keys(data.keys)) if (!(k in DEFAULTS.keys)) delete data.keys[k];
  // v1 saved every default, so a stored "m" was almost always just the old default.
  if (from < 2 && data.cardSize === "m") data.cardSize = "auto";
  // 30 was the first reader default, saved like every value: move it to the new one.
  if (from < 3 && data.readerPreload === 30) data.readerPreload = 20;
  // "Hide ticked" is now All with hidden galleries removed.
  if (from < 4 && data.mode === "hide") data.hideMode = "remove";
  // v5: "warning tags" are called highlight tags everywhere.
  if (from < 5) {
    for (const site of Object.values(data.sites || {})) {
      if (site && "warningTags" in site) {
        if (site.highlightTags === undefined) site.highlightTags = site.warningTags;
        delete site.warningTags;
      }
    }
    if (data.sort === "warn-first") data.sort = "highlight-first";
  }
  if (data.mode !== "only") data.mode = "all";
  if (data.hideMode !== "remove") data.hideMode = "blur";
  data.version = SETTINGS_VERSION;
  return data;
}

/** Below this width (px) the "auto" card size is small. */
export const NARROW_PX = 700;

/** The card size to show now: "auto" follows the window width. */
export function cardSizeNow(value, width = globalThis.innerWidth || 1024) {
  if (value === "auto") return width < NARROW_PX ? "s" : "m";
  return value || "m";
}

class Settings extends Emitter {
  constructor() {
    super();
    this.data = this._load();
    // Another tab saved: take its values and tell this tab what changed.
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
    const parsed = JSON.parse(json);
    this.data = fromStored(parsed);
    this.save();
    this.emit("change", { key: "*" });
  }
}

export const settings = new Settings();
