// Highlight tags: tags the user wants to see at a glance on cards.
// Each entry: { name, code, color, enabled }
//   name     tag name ("netorare"); matched against plain tags
//   code     what the card shows: text or emoji ("ntr", "💔"), an image URL,
//            or "" for the tag name itself
//   color    chip color "#rrggbb", or "" for the theme's default red
//   enabled  false = kept in the list but not used (no chip, not in the panel)
// Stored per site in settings.sites[id].warningTags (the old name; null = the
// site's defaults). Old entries were { name, code } only.

import { normName } from "./model.js";

export const MAX_CODE = 32; // characters of text: room for a whole tag name

/** Default highlight tags, all on. An empty code shows the tag name itself. */
export function defaultHighlights(extra = []) {
  return [
    { name: "netorare", code: "ntr" },
    ...extra,
    { name: "rape", code: "" },
    { name: "blackmail", code: "" },
    { name: "cheating", code: "" },
    { name: "orgasm denial", code: "" },
  ];
}

/** What a chip shows for an entry: its code, or the whole tag name. */
export function shownAs(e) {
  return e.code || e.name;
}

const COLOR = /^#[0-9a-f]{6}$/i;

/** An image to show instead of text: http(s) URL or a data: image. */
export function isImageCode(code) {
  return /^(https?:\/\/\S+|data:image\/[a-z+.-]+[;,]\S*)$/i.test(code || "");
}

/** One entry, cleaned up; null if it has no tag name. */
export function cleanEntry(e) {
  const name = normName(e?.name || "");
  if (!name) return null;
  let code = String(e.code ?? "").trim();
  if (!isImageCode(code)) code = [...code].slice(0, MAX_CODE).join("");
  const color = COLOR.test(e.color || "") ? e.color.toLowerCase() : "";
  return { name, code, color, enabled: e.enabled !== false };
}

/** A whole list: cleaned, first entry wins for a repeated name. */
export function cleanList(list) {
  const out = [];
  const seen = new Set();
  for (const e of Array.isArray(list) ? list : []) {
    const c = cleanEntry(e);
    if (c && !seen.has(c.name)) {
      seen.add(c.name);
      out.push(c);
    }
  }
  return out;
}

/** The entries in use (enabled). */
export function activeList(list) {
  return cleanList(list).filter((e) => e.enabled);
}

/** Black or white text, whichever reads better on this color. */
export function textOn(color) {
  if (!COLOR.test(color || "")) return "";
  const n = parseInt(color.slice(1), 16);
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.6 ? "#000" : "#fff";
}

/** File format for export/import. Accepts a bare array too. */
export function exportList(site, list) {
  return JSON.stringify({ hqol: "highlight-tags", site, tags: cleanList(list) }, null, 2);
}

export function importList(text) {
  const data = JSON.parse(text);
  const list = Array.isArray(data) ? data : data?.tags;
  if (!Array.isArray(list)) throw new Error("no tag list in the file");
  return cleanList(list);
}
