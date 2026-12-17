// nhentai reader extras:
// - write reader defaults to localStorage["reader"] if the user has none yet
// - add the stored preload value (e.g. 30) to the reader's preload dropdown,
//   which only lists 0–5, so the setting shows and stays selectable.

export const READER_DEFAULTS = {
  version: 2,
  preload: 30,
  turning_behavior: "left",
  image_scaling: "fit-horizontal",
  jump_on_turn: "image",
  scroll_speed: 5,
  zoom: 100,
};

export function ensureReaderDefaults(defaults = READER_DEFAULTS) {
  try {
    if (localStorage.getItem("reader") == null) localStorage.setItem("reader", JSON.stringify(defaults));
  } catch {
    /* ignore */
  }
}

function storedPreload() {
  try {
    return JSON.parse(localStorage.getItem("reader") || "{}").preload;
  } catch {
    return undefined;
  }
}

/** The preload <select>: its options are page counts with 0 = Disabled. */
function findPreloadSelect(root) {
  return [...root.querySelectorAll("select")].find((s) => [...s.options].some((o) => o.value === "0" && /disabled/i.test(o.textContent)));
}

export function watchReaderSettings() {
  const fix = () => {
    const sel = findPreloadSelect(document);
    const want = storedPreload();
    if (!sel || want == null) return;
    const v = String(want);
    if (![...sel.options].some((o) => o.value === v)) {
      const opt = document.createElement("option");
      opt.value = v;
      opt.textContent = `${v} pages`;
      opt.dataset.hqol = "1";
      sel.append(opt);
    }
    const apply = () => {
      if (sel.value !== v && !sel.dataset.hqolTouched) {
        sel.value = v;
        [...sel.options].forEach((o) => (o.selected = o.value === v));
      }
    };
    // Svelte sets the bound value while rendering; apply ours after it.
    apply();
    requestAnimationFrame(apply);
    setTimeout(apply, 150);
    if (!sel.dataset.hqolWatch) {
      sel.dataset.hqolWatch = "1";
      sel.addEventListener("change", () => (sel.dataset.hqolTouched = "1"));
    }
  };
  const obs = new MutationObserver(() => {
    if (document.querySelector(".ui-modal select")) fix();
  });
  obs.observe(document.body, { childList: true, subtree: true });
  return () => obs.disconnect();
}
