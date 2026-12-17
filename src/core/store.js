// Stores: FilterState (one per page, shared by all list areas) and
// AreaStore (one per list area: its items, order and page range).

import { Emitter } from "./events.js";
import { tagKey, warningsOf, PLAIN_NS } from "./model.js";

export class FilterState extends Emitter {
  constructor({ mode = "highlight", marked = [], languages = [], warningTags = [] } = {}) {
    super();
    this.mode = mode;
    this.marked = new Set(marked);
    this.languages = new Set(languages);
    this.warningTags = warningTags;
    // classify() results, per item. Valid while the filter's rev and the
    // item's tags array and language are the ones they were computed from.
    this.rev = 0;
    this._cls = new WeakMap();
  }

  /** Every filter change goes through "change" (also code that edits the sets directly). */
  emit(event, data) {
    if (event === "change") this.rev++;
    return super.emit(event, data);
  }

  setMode(mode) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.emit("change", { what: "mode" });
  }

  toggleTag(key, on = !this.marked.has(key)) {
    if (on) this.marked.add(key);
    else this.marked.delete(key);
    this.emit("change", { what: "tags" });
  }

  setTags(keys, on) {
    for (const k of keys) on ? this.marked.add(k) : this.marked.delete(k);
    this.emit("change", { what: "tags" });
  }

  toggleLanguage(code, on = !this.languages.has(code)) {
    if (on) this.languages.add(code);
    else this.languages.delete(code);
    this.emit("change", { what: "languages" });
  }

  setWarningTags(list) {
    this.warningTags = list;
    this.emit("change", { what: "warnings" });
  }

  /** Is this tag ticked? A bare name also matches plain namespaces (female:x, male:x, ...). */
  isMarked(t) {
    return this.marked.has(tagKey(t)) || (PLAIN_NS.has(t.ns) && this.marked.has(t.name));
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
    const warnings = warningsOf(item, this.warningTags);
    const warnKeys = new Set(warnings.map((w) => w.name));
    const markedTags = (item.tags || []).filter((t) => this.isMarked(t));
    const markedWarnings = warnings.filter((w) => this.marked.has(w.name));
    const markedOther = markedTags.filter((t) => !(PLAIN_NS.has(t.ns) && warnKeys.has(t.name)));
    const isMarked = markedTags.length > 0;
    const known = item.tags != null;
    const langOk = !this.languages.size || this.languages.has(item.language || "other");

    let visible = langOk;
    if (known && this.mode === "only") visible = visible && isMarked;
    if (known && this.mode === "hide") visible = visible && !isMarked;

    return {
      visible,
      known,
      highlighted: isMarked && this.mode !== "hide",
      warnings, // all warning tags present (shown as chips even if not marked)
      markedWarnings,
      picked: markedOther.map((t) => t.name), // other ticked tags, shown by name
    };
  }

  toJSON() {
    return { mode: this.mode, marked: [...this.marked], languages: [...this.languages] };
  }
}

export class AreaStore extends Emitter {
  constructor() {
    super();
    this.items = new Map();
    this.order = [];
    this.removed = new Set();
    this.pageFirst = 1; // first page shown
    this.pageLoaded = 1; // last page loaded
    this.pageMax = 1; // last page that exists
    this.rev = 0; // bumped on add/update/remove: the counts below are cached by it
    this._counts = {};
  }

  emit(event, data) {
    if (event === "add" || event === "update" || event === "remove") this.rev++;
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
      if (this.items.has(it.id) || this.removed.has(it.id)) continue;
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

  remove(ids) {
    const gone = [];
    for (const id of ids) {
      if (!this.items.has(id)) continue;
      this.items.delete(id);
      this.removed.add(id);
      gone.push(id);
    }
    if (gone.length) {
      this.order = this.order.filter((id) => this.items.has(id));
      this.emit("remove", gone);
    }
    return gone;
  }

  list() {
    return this.order.map((id) => this.items.get(id));
  }

  /** Map tagKey -> { tag, count } over current items. */
  tagCounts() {
    return this._cached("tags", () => this._tagCounts());
  }

  _tagCounts() {
    const counts = new Map();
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
    const counts = new Map();
    for (const it of this.items.values()) {
      const l = it.language || "other";
      counts.set(l, (counts.get(l) || 0) + 1);
    }
    return counts;
  }
}
