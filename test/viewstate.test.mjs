// viewstate: #hqol= anchor as input -> sessionStorage, clean URL, bookmark link.
import { test } from "node:test";
import assert from "node:assert/strict";

function fakeBrowser(href) {
  const store = new Map();
  globalThis.sessionStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const set = (u) => {
    const url = new URL(u, globalThis.location?.href || href);
    globalThis.location = { href: url.href, origin: url.origin, pathname: url.pathname, search: url.search, hash: url.hash };
  };
  set(href);
  const routerState = { sveltekit: 1 };
  globalThis.history = { state: routerState, replaceState: (s, _t, u) => ((globalThis.history.state = s), set(u)) };
  return { store, set, routerState };
}

const { readView, writeView, linkWithView } = await import("../src/core/viewstate.js");
const state = { m: "hide", t: ["netorare"], l: ["en"], p: 3 };

test("viewstate: anchor is read once, saved, and removed from the URL", () => {
  const b = fakeBrowser("https://x.test/search?q=a#foo&hqol=" + encodeURIComponent(JSON.stringify(state)));
  assert.deepEqual(readView(), state);
  assert.equal(location.hash, "#foo", "other hash parts stay");
  assert.equal(history.state, b.routerState, "router state kept");
  assert.deepEqual(readView(), state, "reload: from sessionStorage");
});

test("viewstate: per path + search; writes update the saved state", () => {
  fakeBrowser("https://x.test/page/2");
  assert.equal(readView(), null);
  writeView(state);
  assert.deepEqual(readView(), state);
  globalThis.location = { ...location, pathname: "/page/3", search: "" };
  assert.equal(readView(), null, "other list: no state");
  writeView(null);
});

test("viewstate: bookmark link round-trips and a bad anchor is dropped", () => {
  fakeBrowser("https://x.test/?q=tag:x");
  const link = linkWithView(state);
  assert.match(link, /^https:\/\/x\.test\/\?q=tag:x#hqol=/);
  fakeBrowser(link);
  assert.deepEqual(readView(), state);
  assert.equal(location.hash, "");
  fakeBrowser("https://x.test/#hqol=%7Bbroken");
  assert.equal(readView(), null);
  assert.equal(location.hash, "", "broken anchor removed too");
});
