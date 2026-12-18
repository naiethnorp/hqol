// One gallery card, rendered from an Item + its classification.

import { h, clear } from "../core/dom.js";
import { langBadge } from "./flags.js";
import { highlightBadge } from "./badge.js";
import { progressLabel } from "../core/readdb.js";
import { LANGUAGES } from "../core/model.js";
import { settings, cardSizeNow } from "../core/settings.js";

const SIZES_PX = { s: 200, m: 260, l: 340 };
/** Tallest card thumbnail, as height / width (a usual cover is about 1.43). */
const MAX_TALL = 1.6;

export function createCard(item, { onRetry, onInfo } = {}) {
  const img = h("img", { loading: "lazy", decoding: "async", alt: "", referrerpolicy: "no-referrer-when-downgrade" });
  const tl = h("div", { class: "ov tl" });
  // Top right: the ♥, then the info button (touch screens only, see styles: no hover there).
  const heartSlot = h("span", { class: "heart-slot" });
  const info = h("button", {
    class: "info",
    type: "button",
    text: "i",
    title: "Tags and details",
    "aria-label": "Tags and details",
    onclick: (e) => {
      // Inside the card's link: don't open the gallery.
      e.preventDefault();
      e.stopPropagation();
      onInfo?.(current);
    },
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
  // Try other image servers if the thumbnail fails (sites with several CDNs).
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
        // sizes can't use CSS variables. "auto" = the rendered width (lazy images,
        // newer browsers); others take the fallback, a bit above the card width
        // because grid columns stretch.
        img.sizes = `auto, ${SIZES_PX[cardSizeNow(settings.get("cardSize"))] || SIZES_PX.m}px`;
        img.srcset = it.srcset;
      }
    }
    // Follow the cover's shape, but cap tall ones (long strips) so one card can't
    // stretch the whole row; object-fit: cover crops the rest.
    if (it.w && it.h) thumb.style.aspectRatio = it.h / it.w > MAX_TALL ? `1 / ${MAX_TALL}` : `${it.w} / ${it.h}`;

    // top-left: hide-tag chips, highlight chips, then the other ticked tags by name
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
    if (read) bl.append(h("span", { class: ["chip", "read", read.done && "done"], text: read.text, title: read.done ? "Read to the end" : `Read up to page ${it.read.page}` }));
    else if (it.pages) bl.append(h("span", { class: "chip", text: `${it.pages}p` }));

    clear(br);
    if (it.language) {
      const b = langBadge(it.language);
      br.append(h("span", { class: ["chip", "lang", b.flag && "flag"], text: b.text, title: LANGUAGES[it.language] || it.language }));
    }

    el.classList.toggle("hl", cls.highlighted);
    // A hide tag: blurred and faded like the sites' own blacklist, clear on hover.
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
          },
        }),
      );
    } else {
      state.hidden = true;
    }
  }

  return { el, update };
}
