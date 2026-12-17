// View for one list area: toolbar, tag panel, grid of cards, footer.
// Renders from AreaStore + FilterState; user actions go to `actions`.

import { h, clear } from "../core/dom.js";
import { createRoot, applyTheme } from "./root.js";
import { createCard } from "./card.js";
import { Tooltip } from "./tooltip.js";
import { tagKey, PLAIN_NS } from "../core/model.js";
import { langName } from "./flags.js";
import { highlightBadge } from "./badge.js";
import { shownAs } from "../core/highlight.js";
import { settings } from "../core/settings.js";

const MODES = [
  ["highlight", "Highlight", "Mark galleries with ticked tags"],
  ["only", "Only", "Show only galleries with ticked tags"],
  ["hide", "Hide", "Hide galleries with ticked tags"],
];
const MAX_SUGGESTIONS = 12;
const SORTS = [
  ["default", "Site order"],
  ["warn-first", "Ticked first"],
  ["fav-first", "Favorites first"],
  ["pages-desc", "Most pages"],
  ["pages-asc", "Fewest pages"],
];

export class AreaView {
  constructor({ area, store, filter, site, actions, primary }) {
    this.area = area;
    this.store = store;
    this.filter = filter;
    this.site = site;
    this.actions = actions;
    this.primary = primary; // full toolbar + panel
    this.cards = new Map();
    this.tagQuery = "";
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
      wrap.append((this.panel = h("div", { class: "panel", hidden: !settings.get("panelOpen") })));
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
      store.on("remove", (ids) => this.onRemove(ids)),
      filter.on("change", () => this.refreshAll()),
      settings.on("change", ({ key }) => {
        applyTheme(this.host);
        if (key === "infiniteScroll" || key === "autoRemove" || key === "*") this.syncToolbar();
        if (key === "sort" || key === "*") this.applySort();
      }),
    ];
    // "Auto" card size follows the window width (phone rotated, window resized).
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
    this.visObserver.disconnect();
    this.endObserver.disconnect();
    this.host.remove();
  }

  // ---------- toolbar ----------
  buildToolbar() {
    this.modeBtns = MODES.map(([m, label, title]) =>
      h("button", { text: label, title, onclick: () => this.actions.setMode(m) }),
    );
    this.statsEl = h("span", { class: "stats" });
    this.progress = h("div", { class: "progress", hidden: true }, (this.progressBar = h("i")));
    this.loadInput = h("input", { class: "num", type: "number", min: "1", value: "1", title: "Pages to load" });
    this.loadBtn = h("button", { class: "btn", text: "Load more", onclick: () => this.actions.loadMore(parseInt(this.loadInput.value, 10) || 1) });
    this.infiniteBox = h("input", { type: "checkbox", onchange: (e) => settings.set("infiniteScroll", e.target.checked) });
    this.autoRemoveBox = h("input", { type: "checkbox", onchange: (e) => settings.set("autoRemove", e.target.checked) });
    this.panelBtn = h("button", { class: "btn", text: "Tags", onclick: () => this.togglePanel() });
    this.sortSel = h(
      "select",
      { class: "btn", title: "Sort the loaded galleries", onchange: (e) => settings.set("sort", e.target.value) },
      SORTS.map(([v, label]) => h("option", { value: v, text: label, selected: settings.get("sort") === v })),
    );

    const bar = h(
      "div",
      { class: "toolbar" },
      h("span", { class: "brand", text: "HQoL", title: "HQoL – Your QoL H Tools" }),
      h("div", { class: "seg" }, this.modeBtns),
      this.panelBtn,
      this.sortSel,
      h("span", { class: "sep" }),
      this.statsEl,
      this.progress,
      h("span", { class: "grow" }),
      this.area.paginate ? [this.loadInput, this.loadBtn, h("label", { class: "check", title: "Load the next page when you reach the end" }, this.infiniteBox, "Auto-load")] : null,
      h("span", { class: "sep" }),
      h("button", { class: "btn", text: "Remove hidden", title: "Take hidden galleries off the page", onclick: () => this.actions.removeHidden() }),
      h("label", { class: "check", title: "Remove hidden galleries after every load" }, this.autoRemoveBox, "Auto"),
      h("span", { class: "sep" }),
      h("button", { class: "btn icon", text: "⚙", title: "Settings", onclick: () => this.actions.openSettings() }),
      h("button", { class: "btn icon", text: "⇄", title: "Switch to the site's own view (v)", onclick: () => this.actions.toggleView() }),
    );
    this.syncToolbar();
    return bar;
  }

  syncToolbar() {
    if (!this.primary) return;
    this.modeBtns.forEach((b, i) => b.classList.toggle("on", MODES[i][0] === this.filter.mode));
    this.infiniteBox && (this.infiniteBox.checked = settings.get("infiniteScroll"));
    this.autoRemoveBox.checked = settings.get("autoRemove");
    this.panelBtn.classList.toggle("on", !this.panel?.hidden);
    const remaining = this.store.pageMax - this.store.pageLoaded;
    if (this.loadBtn) {
      this.loadBtn.disabled = this.busy || remaining <= 0;
      this.loadInput.max = String(Math.max(1, remaining));
      this.loadInput.disabled = remaining <= 0;
    }
  }

  togglePanel(force) {
    if (!this.panel) return;
    this.panel.hidden = force != null ? !force : !this.panel.hidden;
    settings.set("panelOpen", !this.panel.hidden);
    if (!this.panel.hidden) this.renderPanel();
    this.syncToolbar();
  }

  // ---------- panel ----------
  schedulePanel() {
    if (!this.panel || this.panel.hidden) return;
    clearTimeout(this.panelTimer);
    this.panelTimer = setTimeout(() => {
      // A background update that changed neither the items nor the filter: keep the panel as it is.
      if (this.panelKey !== this.panelStateKey()) this.renderPanel();
    }, 150);
  }

  panelStateKey() {
    return `${this.store.rev}:${this.filter.rev}`;
  }

  renderPanel() {
    const panel = this.panel;
    if (!panel || panel.hidden) return;
    this.panelKey = this.panelStateKey();
    const focused = this.shadow.activeElement?.classList.contains("search");
    clear(panel);
    const counts = this.store.tagCounts();
    const f = this.filter;

    // Languages
    if (this.site.capabilities?.language) {
      const langs = [...this.store.languageCounts()].sort((a, b) => b[1] - a[1]);
      if (langs.length) {
        panel.append(
          h(
            "div",
            null,
            h("div", { class: "group-head" }, "Language", h("span", { class: "muted", text: f.languages.size ? "" : "(all shown)" }), h("span", { class: "grow" }),
              f.languages.size ? h("button", { class: "link", text: "Show all", onclick: () => { f.languages.clear(); f.emit("change", { what: "languages" }); } }) : null),
            h(
              "div",
              { class: "tags" },
              langs.map(([code, n]) =>
                this.tagChip({
                  label: langName(code),
                  count: n,
                  on: f.languages.has(code),
                  onchange: (on) => f.toggleLanguage(code, on),
                }),
              ),
            ),
          ),
        );
      }
    }

    // Highlight tags (the site's warning tags; internally still `warningTags`)
    const warnKeys = f.warningTags.map((w) => w.name);
    panel.append(
      h(
        "div",
        null,
        h(
          "div",
          { class: "group-head" },
          "Highlight tags",
          h("span", { class: "grow" }),
          h("button", { class: "link", text: "All", onclick: () => f.setTags(warnKeys, true) }),
          h("button", { class: "link", text: "None", onclick: () => f.setTags(warnKeys, false) }),
        ),
        h(
          "div",
          { class: "tags" },
          f.warningTags.map((w) =>
            this.tagChip({
              // Name only when the badge reads differently ("ntr" → netorare).
              label: shownAs(w) === w.name ? "" : w.name,
              badge: highlightBadge(w),
              count: plainCount(counts, w.name),
              on: f.marked.has(w.name),
              warn: true,
              onchange: (on) => f.toggleTag(w.name, on),
            }),
          ),
        ),
      ),
    );

    // Tags: only the picked ones are shown (with ×); typing suggests tags from
    // the loaded galleries.
    const warnSet = new Set(warnKeys);
    const picked = [...f.marked].filter((k) => !warnSet.has(k)).sort();
    const q = this.tagQuery.trim().toLowerCase();
    let sugs = [];
    if (q) {
      sugs = [...counts.values()]
        .filter((c) => !f.marked.has(c.key) && !(PLAIN_NS.has(c.tag.ns) && warnSet.has(c.tag.name)))
        .map((c) => ({ c, at: c.tag.name.startsWith(q) || c.key.startsWith(q) ? 0 : c.key.includes(q) ? 1 : -1 }))
        .filter((x) => x.at >= 0)
        .sort((a, b) => a.at - b.at || b.c.count - a.c.count || a.c.key.localeCompare(b.c.key))
        .slice(0, MAX_SUGGESTIONS)
        .map((x) => x.c);
    }
    this.sugIndex = Math.min(this.sugIndex || 0, Math.max(0, sugs.length - 1));
    const add = (key) => {
      this.tagQuery = "";
      this.sugIndex = 0;
      this.keepSearchFocus = true;
      f.toggleTag(key, true);
      this.renderPanel();
    };
    const search = h("input", {
      class: "search",
      type: "search",
      placeholder: "Find a tag…",
      autocomplete: "off",
      value: this.tagQuery,
      oninput: (e) => {
        this.tagQuery = e.target.value;
        this.sugIndex = 0;
        this.renderPanel();
      },
      onkeydown: (e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          if (!sugs.length) return;
          this.sugIndex = (this.sugIndex + (e.key === "ArrowDown" ? 1 : -1) + sugs.length) % sugs.length;
          this.renderPanel();
        } else if (e.key === "Enter") {
          e.preventDefault();
          if (sugs[this.sugIndex]) add(sugs[this.sugIndex].key);
        } else if (e.key === "Escape") {
          e.stopPropagation();
          this.tagQuery = "";
          this.renderPanel();
        }
      },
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
          "Tags",
          h("span", { class: "muted", text: picked.length ? "" : "(none picked)" }),
          h("span", { class: "grow" }),
          picked.length ? h("button", { class: "link", text: "Clear", onclick: () => f.setTags(picked, false) }) : null,
        ),
        h(
          "div",
          { class: "tags picked" },
          picked.map((key) => {
            const [ns, name] = nsOf(key);
            const n = counts.get(key)?.count;
            return h(
              "span",
              { class: "tag on pill" },
              ns ? h("span", { class: "ns", text: `${ns}:` }) : null,
              h("span", { class: "name", text: name }),
              n != null ? h("span", { class: "count", text: String(n) }) : null,
              h("button", { class: "x", text: "×", title: `Remove ${key}`, "aria-label": `Remove ${key}`, onclick: () => f.toggleTag(key, false) }),
            );
          }),
          h(
            "div",
            { class: "finder" },
            search,
            q
              ? h(
                  "div",
                  { class: "sugs", role: "listbox" },
                  sugs.length
                    ? sugs.map((c, i) =>
                        h(
                          "div",
                          {
                            class: ["sug", i === this.sugIndex && "sel"],
                            role: "option",
                            onmousedown: (e) => {
                              e.preventDefault(); // keep focus in the input
                              add(c.key);
                            },
                            // mousemove, not mouseenter: a list opening under a resting pointer must not move the selection.
                            onmousemove: () => {
                              if (this.sugIndex === i) return;
                              this.sugIndex = i;
                              this.shadow.querySelectorAll(".sug").forEach((el, j) => el.classList.toggle("sel", j === i));
                            },
                          },
                          c.tag.ns !== "tag" ? h("span", { class: "ns", text: `${c.tag.ns}:` }) : null,
                          h("span", { class: "name", text: c.tag.name }),
                          h("span", { class: "count", text: String(c.count) }),
                        ),
                      )
                    : h("div", { class: "sug none", text: counts.size ? "No tag matches" : "Tags appear as galleries load" }),
                )
              : null,
          ),
        ),
      ),
    );
    if (focused || this.keepSearchFocus) {
      this.keepSearchFocus = false;
      search.focus();
      search.setSelectionRange(search.value.length, search.value.length);
    }
  }

  tagChip({ ns, label, badge, count, on, warn, onchange }) {
    const box = h("input", { type: "checkbox", checked: on, onchange: (e) => onchange(e.target.checked) });
    return h(
      "label",
      { class: ["tag", on && "on", warn && "warn"] },
      box,
      ns ? h("span", { class: "ns", text: `${ns}:` }) : null,
      badge || null,
      label ? h("span", { class: "name", text: label }) : null,
      count != null ? h("span", { class: "count", text: String(count) }) : null,
    );
  }

  // ---------- grid ----------
  info(item) {
    return { item, cls: this.filter.classify(item), isMarked: (t) => this.filter.isMarked(t) };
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
    if (settings.get("sort") !== "default") this.applySort();
    this.tooltip.refresh(it.id);
    this.afterChange();
  }

  onRemove(ids) {
    for (const id of ids) {
      const card = this.cards.get(id);
      if (!card) continue;
      this.visObserver.unobserve(card.el);
      card.el.remove();
      this.cards.delete(id);
    }
    this.afterChange();
  }

  /** Sort with CSS `order`, so cards never move in the DOM. */
  applySort() {
    clearTimeout(this.sortTimer);
    this.sortTimer = setTimeout(() => {
      const mode = settings.get("sort");
      const list = this.store.list();
      if (this.sortSel) this.sortSel.value = mode;
      const idx = new Map(list.map((it, i) => [it.id, i]));
      const key = {
        default: () => 0,
        "warn-first": (it) => (this.filter.classify(it).highlighted ? 0 : 1),
        "fav-first": (it) => (it.fav ? 0 : 1),
        "pages-desc": (it) => -(it.pages || 0),
        "pages-asc": (it) => it.pages || 1e9,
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

  setProgress(done, total) {
    if (!this.progress) return;
    this.progress.hidden = !total || done >= total;
    this.progressBar.style.width = total ? `${Math.round((done / total) * 100)}%` : "0";
    this.progress.title = `Tags: ${done} / ${total}`;
  }

  renderStats() {
    let shown = 0, hidden = 0, pending = 0, failed = 0;
    for (const it of this.store.items.values()) {
      const c = this.filter.classify(it);
      if (c.visible) shown++;
      else hidden++;
      if (it.tags == null) it.status === "error" ? failed++ : pending++;
    }
    const s = this.store;
    const pages = s.pageLoaded > s.pageFirst ? `${s.pageFirst}–${s.pageLoaded}` : `${s.pageLoaded}`;
    const parts = [
      ["Shown", shown],
      ["Hidden", hidden],
      ["Removed", s.removed.size],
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
        h("span", { class: "muted", text: `${remaining} more page${remaining > 1 ? "s" : ""}` }),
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
      (it) => this.actions.needInfo(it, 100),
    );
  }

  onHover(e) {
    // No real hover on touch screens: a tap's emulated mouseover would open it.
    if (NO_HOVER()) return;
    const card = e.target.closest?.(".card");
    if (!card || card === this.hoverCard) return;
    if (this.hoverCard) this.tooltip.leave(this.hoverCard);
    this.hoverCard = card;
    const id = card.dataset.id;
    this.tooltip.hover(
      card,
      () => this.info(this.store.items.get(id) || { id, title: "", tags: [] }),
      (it) => this.actions.needInfo(it, 100),
    );
  }

  onLeave(e) {
    const card = e.target.closest?.(".card");
    if (!card || card.contains(e.relatedTarget)) return;
    this.tooltip.leave(card);
    if (this.hoverCard === card) this.hoverCard = null;
  }
}

const NO_HOVER = () => matchMedia("(hover: none)").matches;

function plainCount(counts, name) {
  let n = 0;
  for (const c of counts.values()) if (PLAIN_NS.has(c.tag.ns) && c.tag.name === name) n += c.count;
  return n;
}

export { tagKey };
