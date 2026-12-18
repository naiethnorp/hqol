// View for one list area: toolbar, tag panel, grid of cards, footer.
// Renders from AreaStore + FilterState; user actions go to `actions`.

import { h, clear, svg } from "../core/dom.js";
import { createRoot, applyTheme } from "./root.js";
import { createCard } from "./card.js";
import { Tooltip } from "./tooltip.js";
import { tagKey, PLAIN_NS } from "../core/model.js";
import { langName } from "./flags.js";
import { highlightBadge } from "./badge.js";
import { shownAs } from "../core/highlight.js";
import { settings } from "../core/settings.js";

const MODES = [
  ["all", "All", "▦", "All galleries, ticked tags highlighted (h)"],
  ["only", "Only", "◎", "Only galleries with a highlighted tag (o)"],
];
// What happens to galleries with a hidden tag; the button shows the current one.
const HIDE_MODES = {
  blur: ["Blur", "▒", "Galleries with a hidden tag are blurred (x: remove them instead)"],
  remove: ["Remove", "⊘", "Galleries with a hidden tag are removed (x: blur them instead)"],
};
const MAX_SUGGESTIONS = 12;

/** Price-tag icon for the Tags button, drawn in the text color. */
function tagIcon() {
  return svg(
    "svg",
    { viewBox: "0 0 24 24", width: "15", height: "15", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linejoin": "round", "aria-hidden": "true" },
    svg("path", { d: "M3 4.5V11l9.5 9.5a1.5 1.5 0 0 0 2.1 0l5.9-5.9a1.5 1.5 0 0 0 0-2.1L11 3H4.5A1.5 1.5 0 0 0 3 4.5Z" }),
    svg("circle", { cx: "7.5", cy: "7.5", r: "1.5", fill: "currentColor", stroke: "none" }),
  );
}
const SORTS = [
  ["default", "Site order"],
  ["warn-first", "Highlighted first"],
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
      filter.on("change", () => {
        this.refreshAll();
        this.syncToolbar();
      }),
      settings.on("change", ({ key }) => {
        applyTheme(this.host);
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
    this.modeBtns = MODES.map(([m, label, icon, title]) =>
      h("button", { title, "aria-label": label, onclick: () => this.actions.setMode(m) },
        h("span", { class: "ic", text: icon }), h("span", { class: "lbl", text: label })),
    );
    this.hideBtn = h("button", { class: "btn hidemode", onclick: () => this.actions.toggleHideMode() },
      (this.hideIc = h("span", { class: "ic" })), (this.hideLbl = h("span", { class: "lbl" })));
    this.statsEl = h("span", { class: "stats full" });
    this.statsShort = h("span", { class: "stats short", title: "Shown / loaded" });
    this.progress = h("div", { class: "progress", hidden: true }, (this.progressBar = h("i")));
    this.tagCount = h("b", { class: "count" });
    this.panelBtn = h("button", { class: "btn tagsbtn", title: "Tag panel (t)", "aria-label": "Tags", onclick: () => this.togglePanel() },
      h("span", { class: "ic" }, tagIcon()), h("span", { class: "lbl", text: "Tags" }), this.tagCount);
    const sortSelect = () =>
      h(
        "select",
        { title: "Sort the loaded galleries", "aria-label": "Sort", onchange: (e) => settings.set("sort", e.target.value) },
        SORTS.map(([v, label]) => h("option", { value: v, text: label, selected: settings.get("sort") === v })),
      );
    // One in the bar, one in the ⋯ menu (very narrow bars), kept in step by applySort.
    this.sortSel = sortSelect();
    this.menuSort = sortSelect();
    const sort = h("label", { class: "btn sort" }, h("span", { class: "ic", text: "⇅" }), this.sortSel);

    // Pages per load: one input in the bar, one in the menu, kept in step.
    const pages = () => parseInt(this.loadInput.value, 10) || 1;
    const syncPages = (from, to) => (to.value = from.value);
    this.loadInput = h("input", { class: "num", type: "number", min: "1", value: "1", title: "Pages to load", oninput: () => syncPages(this.loadInput, this.menuPages) });
    this.menuPages = h("input", { class: "num", type: "number", min: "1", value: "1", oninput: () => syncPages(this.menuPages, this.loadInput) });
    this.loadBtn = h("button", { class: "btn load", title: "Load more pages (l)", onclick: () => this.actions.loadMore(pages()) },
      h("span", { class: "ic", text: "+" }), h("span", { class: "lbl", text: "Load more" }));

    const settingsBtn = () => h("button", { class: "btn icon", text: "⚙", title: "Settings (s)", onclick: () => { this.closeMenu(); this.actions.openSettings(); } });
    const viewBtn = () => h("button", { class: "btn icon", text: "⇄", title: "Switch to the site's own view (v)", onclick: () => { this.closeMenu(); this.actions.toggleView(); } });

    this.menu = h(
      "div",
      { class: "menu", hidden: true },
      h("div", { class: "menu-head" }, h("span", { class: "brand", text: "HQoL – Your QoL H Tools" }), (this.menuStats = h("span", { class: "stats" }))),
      paginate ? h("label", { class: "menu-row" }, "Pages per load", this.menuPages) : null,
      h("label", { class: "menu-row sort-row" }, "Sort", this.menuSort),
      h("button", { class: "menu-row item", onclick: () => { this.closeMenu(); this.actions.openSettings(); } }, h("span", { text: "⚙" }), "Settings", h("kbd", { text: "s" })),
      h("button", { class: "menu-row item", onclick: () => { this.closeMenu(); this.actions.toggleView(); } }, h("span", { text: "⇄" }), "Site's own view", h("kbd", { text: "v" })),
    );
    this.menuBtn = h("button", { class: "btn icon more", text: "⋯", title: "More", "aria-haspopup": "menu", onclick: () => this.toggleMenu() });

    const bar = h(
      "div",
      { class: "toolbar" },
      h("span", { class: "brand", text: "HQoL", title: "HQoL – Your QoL H Tools" }),
      h("div", { class: "seg" }, this.modeBtns),
      this.hideBtn,
      this.panelBtn,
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
      this.menu,
    );
    // Close the menu on a tap elsewhere (the path crosses the shadow root) or Escape.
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
    const [label, icon, title] = HIDE_MODES[this.filter.hideMode];
    this.hideLbl.textContent = label;
    this.hideIc.textContent = icon;
    this.hideBtn.title = title;
    this.hideBtn.setAttribute("aria-label", `Hidden galleries: ${label}`);
    this.hideBtn.classList.toggle("on", this.filter.hideMode === "remove");
    this.panelBtn.classList.toggle("on", !this.panel?.hidden);
    const ticked = this.filter.marked.size + this.filter.hidden.size;
    this.tagCount.textContent = ticked ? String(ticked) : "";
    this.tagCount.hidden = !ticked;
    const remaining = this.store.pageMax - this.store.pageLoaded;
    if (this.area.paginate) {
      this.loadBtn.disabled = this.busy || remaining <= 0;
      for (const input of [this.loadInput, this.menuPages]) {
        input.max = String(Math.max(1, remaining));
        input.disabled = remaining <= 0;
      }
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

    // Hide tags: galleries with a ticked one are blurred or removed.
    const hideKeys = f.hiddenTags.map((w) => w.name);
    panel.append(
      h(
        "div",
        null,
        h(
          "div",
          { class: "group-head" },
          "Hide tags",
          hideKeys.length ? null : h("span", { class: "muted", text: "(none: add them in settings)" }),
          h("span", { class: "grow" }),
          hideKeys.length ? h("button", { class: "link", text: "All", onclick: () => f.setHidden(hideKeys, true) }) : null,
          hideKeys.length ? h("button", { class: "link", text: "None", onclick: () => f.setHidden(hideKeys, false) }) : null,
        ),
        h(
          "div",
          { class: "tags" },
          f.hiddenTags.map((w) =>
            this.tagChip({
              label: shownAs(w) === w.name ? "" : w.name,
              badge: highlightBadge(w, { hide: true }),
              count: plainCount(counts, w.name),
              on: f.hidden.has(w.name),
              warn: true,
              onchange: (on) => f.toggleHidden(w.name, on),
            }),
          ),
        ),
      ),
    );

    // Tags: only the picked ones are shown (click flips highlight / hide, ×
    // removes); typing suggests tags from the loaded galleries.
    const warnSet = new Set(warnKeys);
    const hideSet = new Set(hideKeys);
    const listed = (c) => PLAIN_NS.has(c.tag.ns) && (warnSet.has(c.tag.name) || hideSet.has(c.tag.name));
    const picked = [
      ...[...f.marked].filter((k) => !warnSet.has(k)).map((key) => ({ key, hide: false })),
      ...[...f.hidden].filter((k) => !hideSet.has(k)).map((key) => ({ key, hide: true })),
    ].sort((a, b) => a.key.localeCompare(b.key));
    const q = this.tagQuery.trim().toLowerCase();
    let sugs = [];
    if (q) {
      sugs = [...counts.values()]
        .filter((c) => !f.marked.has(c.key) && !f.hidden.has(c.key) && !listed(c))
        .map((c) => ({ c, at: c.tag.name.startsWith(q) || c.key.startsWith(q) ? 0 : c.key.includes(q) ? 1 : -1 }))
        .filter((x) => x.at >= 0)
        .sort((a, b) => a.at - b.at || b.c.count - a.c.count || a.c.key.localeCompare(b.c.key))
        .slice(0, MAX_SUGGESTIONS)
        .map((x) => x.c);
    }
    this.sugIndex = Math.min(this.sugIndex || 0, Math.max(0, sugs.length - 1));
    const add = (key, hide = false) => {
      this.tagQuery = "";
      this.sugIndex = 0;
      this.keepSearchFocus = true;
      hide ? f.toggleHidden(key, true) : f.toggleTag(key, true);
      this.renderPanel();
    };
    const search = h("input", {
      class: "search",
      type: "search",
      placeholder: "Find a tag…",
      title: "Enter: highlight the tag. Shift+Enter: hide galleries with it",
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
          if (sugs[this.sugIndex]) add(sugs[this.sugIndex].key, e.shiftKey);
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
          picked.length
            ? h("button", {
                class: "link",
                text: "Clear",
                onclick: () => {
                  f.setTags(picked.filter((p) => !p.hide).map((p) => p.key), false);
                  f.setHidden(picked.filter((p) => p.hide).map((p) => p.key), false);
                },
              })
            : null,
        ),
        h(
          "div",
          { class: "tags picked" },
          picked.map(({ key, hide }) => {
            const [ns, name] = nsOf(key);
            const n = counts.get(key)?.count;
            // Click the chip: highlight <-> hide. ×: remove.
            const flip = () => (hide ? f.toggleTag(key, true) : f.toggleHidden(key, true));
            return h(
              "span",
              {
                class: ["tag on pill", hide && "hide"],
                role: "button",
                tabindex: "0",
                title: hide ? `Hidden: ${key}. Click to highlight it instead` : `Highlighted: ${key}. Click to hide it instead`,
                onclick: flip,
                onkeydown: (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), flip()),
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
                },
              }),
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
                          h("button", {
                            class: "sug-hide",
                            text: "⊘",
                            title: "Hide galleries with this tag (Shift+Enter)",
                            "aria-label": `Hide ${c.key}`,
                            onmousedown: (e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              add(c.key, true);
                            },
                          }),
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
    if (settings.get("sort") !== "default") this.applySort();
    this.tooltip.refresh(it.id);
    this.afterChange();
  }

  /** Sort with CSS `order`, so cards never move in the DOM. */
  applySort() {
    clearTimeout(this.sortTimer);
    this.sortTimer = setTimeout(() => {
      const mode = settings.get("sort");
      const list = this.store.list();
      if (this.sortSel) this.sortSel.value = this.menuSort.value = mode;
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
      ...(blurred ? [["Blurred", blurred]] : []),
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
    // Narrow toolbars show "shown/loaded" instead; the full line is its tooltip.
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
