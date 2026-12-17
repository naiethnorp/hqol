// nhentai's own reader (used when the HQoL view is off):
// - write reader defaults to localStorage["reader"] if the user has none yet.
//   No preload: the site's own default (3) stays.
// - older HQoL versions wrote preload 30 and added it to the site's menu, which
//   only offers 0–5; a stored value above that goes back to the site's default.

export const SITE_PRELOAD_MAX = 5;
export const SITE_PRELOAD_DEFAULT = 3;

export const READER_DEFAULTS = {
  version: 2,
  preload: SITE_PRELOAD_DEFAULT,
  turning_behavior: "left",
  image_scaling: "fit-horizontal",
  jump_on_turn: "image",
  scroll_speed: 5,
  zoom: 100,
};

/** The stored reader settings with our fixes, or null if nothing needs writing. */
export function fixReaderSettings(raw, defaults = READER_DEFAULTS) {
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

export function ensureReaderDefaults(defaults = READER_DEFAULTS) {
  try {
    const fixed = fixReaderSettings(localStorage.getItem("reader"), defaults);
    if (fixed) localStorage.setItem("reader", JSON.stringify(fixed));
  } catch {
    /* ignore */
  }
}
