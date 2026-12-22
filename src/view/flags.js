// Language flags, drawn as inline SVG (flag-svgs.js) rather than flag emoji:
// Windows has no flag emoji and draws the two letters instead, so SVG looks
// the same everywhere. Built with DOMParser (no innerHTML), so no CSP or
// Trusted Types trouble on the sites.

import { LANG_COUNTRY, LANGUAGES } from "../core/model.js";
import { FLAG_SVGS } from "./flag-svgs.js";

const parsed = new Map();
let seq = 0;

/** A fresh <svg> flag for a language, or null (zxx, other, unknown). */
export function flagSvg(lang) {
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
  const svg = document.importNode(tpl, true);
  // Each copy gets its own ids: clipPath / use references are looked up
  // by id in the whole shadow root, and a copy inside a hidden card may not render.
  const n = ++seq;
  for (const el of svg.querySelectorAll("[id]")) el.id = `${el.id}-${n}`;
  for (const el of svg.querySelectorAll("[clip-path], [href]")) {
    for (const a of ["clip-path", "href"]) {
      const v = el.getAttribute(a);
      if (v) el.setAttribute(a, v.replace(/#([\w-]+)/, `#$1-${n}`));
    }
  }
  svg.setAttribute("class", "flag");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("preserveAspectRatio", "none");
  return svg;
}

/** Card badge: { node, flag }: the flag if there is one, else the code as text. */
export function langBadge(lang) {
  const svg = flagSvg(lang);
  return svg ? { node: svg, flag: true } : { node: lang, flag: false };
}

/** Flag (or null) for the panel chip; the name goes beside it as text. */
export const langFlag = flagSvg;

/** Language name, for text. */
export function langName(lang) {
  return LANGUAGES[lang] || lang;
}
