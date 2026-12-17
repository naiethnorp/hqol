// View state of a list page (mode, marked tags, languages, pages loaded), kept
// in sessionStorage per path + search, so reload and back/forward restore it
// in this tab without anything in the URL.
//
// A  #hqol=<json>  anchor (from a bookmark made with "Copy link with current
// view") is read once, stored, and removed from the address bar.

const PREFIX = "hqol=";
const KEY = "hqol:view:";

const here = () => location.pathname + location.search;

function parse(raw) {
  try {
    const v = JSON.parse(decodeURIComponent(raw));
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

/** Remove our part of the hash, keeping any other part and the router's history.state. */
function stripHash() {
  const others = location.hash
    .slice(1)
    .split("&")
    .filter((p) => p && !p.startsWith(PREFIX));
  const url = here() + (others.length ? "#" + others.join("&") : "");
  if (url !== here() + location.hash) history.replaceState(history.state, "", url);
}

function load(path) {
  try {
    return parse(sessionStorage.getItem(KEY + path) || "null");
  } catch {
    return null;
  }
}

function save(path, state) {
  try {
    if (state) sessionStorage.setItem(KEY + path, JSON.stringify(state));
    else sessionStorage.removeItem(KEY + path);
  } catch {
    /* storage blocked or full: state just won't survive a reload */
  }
}

/** State for the current page: a #hqol= anchor wins (and is moved to sessionStorage), else this tab's saved state. */
export function readView() {
  const part = location.hash
    .slice(1)
    .split("&")
    .find((p) => p.startsWith(PREFIX));
  if (part) {
    const state = parse(part.slice(PREFIX.length));
    if (state) save(here(), state);
    stripHash();
    if (state) return state;
  }
  return load(here());
}

export function writeView(state) {
  save(here(), state);
}

/** The current URL with the state as an anchor, for bookmarks. */
export function linkWithView(state) {
  const url = location.origin + here();
  return state ? `${url}#${PREFIX}${encodeURIComponent(JSON.stringify(state))}` : url;
}
