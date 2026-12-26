// One gallery card, rendered from an Item + its classification.

import { h, clear, svg } from "../core/dom.js";
import { langBadge } from "./flags.js";
import { highlightBadge } from "./badge.js";
import { progressLabel } from "../core/readdb.js";
import { LANGUAGES } from "../core/model.js";
import { settings, cardSizeNow } from "../core/settings.js";

const SIZES_PX = { s: 200, m: 260, l: 340 };
/** Tallest card thumbnail, as height / width (a usual cover is about 1.43). */
const MAX_TALL = 1.6;

const icon = (d) =>
  svg("svg", { class: "ic", viewBox: "0 0 24 24", width: "14", height: "14", fill: "currentColor", "aria-hidden": "true" }, svg("path", { d }));
// An open book, and a heart.
const BOOK = "M12 6.5C10.3 5.2 7.9 4.5 5 4.5c-1 0-2 .1-3 .3v14c1-.2 2-.3 3-.3 2.9 0 5.3.7 7 2 1.7-1.3 4.1-2 7-2 1 0 2 .1 3 .3v-14c-1-.2-2-.3-3-.3-2.9 0-5.3.7-7 2Zm-1 11.6c-1.7-.8-3.7-1.1-6-1.1-.4 0-.7 0-1 .1V6.6c.3 0 .7-.1 1-.1 2.4 0 4.4.5 6 1.5v10.1Zm9-1c-.3-.1-.6-.1-1-.1-2.3 0-4.3.3-6 1.1V8c1.6-1 3.6-1.5 6-1.5.3 0 .7 0 1 .1v10.5Z";
const HEART = "M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2.1 0 3.6 1.1 4.4 2.4h2c.8-1.3 2.3-2.4 4.4-2.4 3.6 0 5.7 3.7 4.2 7.2C19.5 16.4 12 21 12 21Z";

/** 1234 -> "1.2k", 25000 -> "25k". */
function compact(n) {
  if (n < 1000) return String(n);
  const k = n / 1000;
  return `${k < 10 ? Math.floor(k * 10) / 10 : Math.floor(k)}k`;
}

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
    if (read) bl.append(h("span", { class: ["chip", "ico", "read", read.done && "done"], title: read.done ? "Read to the end" : `Read up to page ${it.read.page}` }, icon(BOOK), read.text));
    else if (it.pages) bl.append(h("span", { class: "chip ico", title: `${it.pages} pages` }, icon(BOOK), String(it.pages)));
    if (it.favorites != null)
      bl.append(h("span", { class: "chip ico favs", title: `Favorited ${it.favorites.toLocaleString()} times` }, icon(HEART), compact(it.favorites)));

    clear(br);
    if (it.language) {
      const b = langBadge(it.language);
      br.append(h("span", { class: ["chip", "lang", b.flag && "flag"], title: LANGUAGES[it.language] || it.language }, b.node));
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
