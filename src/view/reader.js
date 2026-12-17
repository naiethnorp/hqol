// The reader: one page at a time or a strip, over the whole window, the same
// on every site. The controller (features/reader.js) owns the state; this
// draws it and reports clicks back.

import { h, clear } from "../core/dom.js";
import { createRoot } from "./root.js";

const BARS_IDLE_MS = 2000;
const CURSOR_IDLE_MS = 2000;
// The bars come back only when the mouse moves into these strips at the top
// and bottom of the window (not on page turns, not in the middle).
const EDGE_TOP_PX = 90;
const EDGE_BOTTOM_PX = 120;
const DEFAULT_RATIO = 1.414; // page height / width until the image says
const FITS = ["width", "height", "original"];
const FIT_LABEL = { width: "Fit width", height: "Fit height", original: "Original" };

export class ReaderView {
  /** c: the controller (state: data, cur, mode, fit, dir, fav; actions: go, step, …). */
  constructor(c) {
    this.c = c;
    this.root = createRoot("reader");
    this.root.host.style.cssText = "position:fixed;inset:0;z-index:2147482000;margin:0;";
    this.slots = [];
    this.segs = [];
    this.build();
  }

  mount() {
    document.documentElement.append(this.root.host);
    this.render();
    this.poke();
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
      onkeydown: (e) => e.key === "Enter" && e.target.blur(),
    });
    this.heart = h("button", { class: "btn icon r-heart", hidden: true, onclick: () => c.toggleFav() });
    this.top = h(
      "div",
      { class: "r-bar r-top" },
      h("a", { class: "btn", href: c.data.gallery, title: "Back to the gallery (b)", text: "← Gallery" }),
      h("div", { class: "r-title", title: c.data.title, text: c.data.title }),
      this.heart,
      h("span", { class: "r-pos" }, this.pageInput, h("span", { class: "stats", text: ` / ${n}` })),
      btn("⚙", "Settings (s)", () => c.app.openSettings(), "icon"),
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
      h("div", { class: "r-opts" }, this.modeBtn, this.fitBtn, this.dirBtn, btn("▦", "Page grid (g)", () => this.toggleGrid(), "icon")),
    );
    this.edgeLine = h("div", { class: "r-edge" });
    this.stage = h("div", { class: "r-stage", onclick: (e) => this.onStageClick(e) });
    this.stage.addEventListener("scroll", () => this.onScroll(), { passive: true });
    this.grid = h("div", { class: "r-grid", hidden: true, onclick: (e) => e.target === this.grid && this.toggleGrid(false) });

    this.el = h("div", { class: "reader" }, this.stage, this.top, this.bottom, this.edgeLine, this.grid);
    for (const bar of [this.top, this.bottom]) {
      bar.addEventListener("mouseenter", () => (this.overBars = true));
      bar.addEventListener("mouseleave", () => (this.overBars = false));
    }
    this.el.addEventListener("mousemove", (e) => this.onMouseMove(e));
    this.root.body.append(this.el);
  }

  // ---------- bars ----------

  onMouseMove(e) {
    // The pointer hides when the mouse is still, not when the bars hide.
    this.el.classList.remove("still");
    clearTimeout(this.cursorTimer);
    this.cursorTimer = setTimeout(() => this.el.classList.add("still"), CURSOR_IDLE_MS);
    const h = this.el.clientHeight;
    if (e.clientY <= EDGE_TOP_PX || e.clientY >= h - EDGE_BOTTOM_PX || this.overBars) this.poke();
  }

  /** Show the bars, and hide them again after a while without input. */
  poke() {
    this.el.classList.remove("idle");
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      if (this.overBars || !this.grid.hidden || this.root.shadow.activeElement === this.pageInput) return this.poke();
      this.el.classList.add("idle");
    }, BARS_IDLE_MS);
  }

  toggleBars() {
    if (this.el.classList.contains("idle")) this.poke();
    else {
      clearTimeout(this.idleTimer);
      this.el.classList.add("idle");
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
    // In RTL the nav row is mirrored: "next" sits on the left.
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
      { root: this.stage, rootMargin: "100% 0px" },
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

  renderSingle() {
    const c = this.c;
    if (!this.single) return;
    clear(this.single);
    const i = c.cur;
    const img = c.loader.image(i);
    const status = c.loader.status(i);
    this.single.dataset.status = status;
    if (img) this.single.append(img);
    if (status === "loading") this.single.append(h("div", { class: "r-wait", text: `Loading page ${i + 1}…` }));
    if (status === "error") this.single.append(this.failBox(i));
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
        },
      }),
    );
  }

  renderPos() {
    const c = this.c;
    if (this.root.shadow.activeElement !== this.pageInput) this.pageInput.value = String(c.cur + 1);
    this.slider.value = String(c.cur + 1);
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
    const done = loaded === total;
    this.chip.textContent = total ? `▾ ${loaded}/${total}${failed ? ` · ${failed}!` : ""}` : "▾ end";
    this.chip.className = `r-chip${done ? " done" : ""}${failed ? " bad" : ""}`;
    this.chip.title = total ? `${loaded} of the next ${total} pages loaded${failed ? `, ${failed} failed` : ""}` : "Last page";
    const pct = total ? (loaded / total) * 100 : 100;
    this.edgeLine.style.setProperty("--p", `${pct}%`);
    this.edgeLine.classList.toggle("done", done);
  }

  /** A page's load state changed. */
  onStatus(i) {
    this.renderSeg(i);
    this.renderChip();
    const p = this.c.data.pages[i];
    const img = this.c.loader.image(i);
    // Pages without a known size (hentainexus): take it from the image, and keep
    // the view still if a slot above the current page changes height.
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
        },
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
        },
      }),
    );
    this.el.append(this.resume);
    this.resumeTimer = setTimeout(() => this.dropResume(), 15000);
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
      this.renderSingle();
      this.stage.scrollTop = 0;
      this.stage.scrollLeft = c.dir === "rtl" ? this.stage.scrollWidth : 0;
    } else if (!fromScroll) this.scrollToSlot(c.cur);
    this.renderPos();
  }

  scrollToSlot(i) {
    const slot = this.slots[i];
    if (!slot) return;
    this.scrolling = true;
    this.stage.scrollTop = slot.offsetTop;
    requestAnimationFrame(() => (this.scrolling = false));
  }

  /** Strip: the page at the middle of the screen is the current one. */
  onScroll() {
    if (this.c.mode !== "strip" || this.scrolling || this.scrollRaf) return;
    this.scrollRaf = requestAnimationFrame(() => {
      this.scrollRaf = 0;
      const mid = this.stage.scrollTop + this.stage.clientHeight / 2;
      let lo = 0;
      let hi = this.slots.length - 1;
      while (lo < hi) {
        const m = (lo + hi + 1) >> 1;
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
    if ((dir > 0 && before >= max - 2) || (dir < 0 && before <= 2)) return false;
    s.scrollTop = before + dir * s.clientHeight * 0.9;
    return true;
  }

  onStageClick(e) {
    if (e.composedPath().some((el) => el instanceof HTMLElement && /^(BUTTON|A|INPUT)$/.test(el.tagName))) return;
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
          },
        },
        img,
        h("span", { text: String(i + 1) }),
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
}
