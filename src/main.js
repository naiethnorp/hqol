import { findSite } from "./sites/index.js";
import { start } from "./app.js";

const VERSION = __HQOL_VERSION__;
const BUILD = __HQOL_BUILD__;

const site = findSite(window.location);
if (site) {
  console.info(`[hqol] v${VERSION} (${BUILD}) on ${site.id}`);
  start(site, { version: VERSION, build: BUILD });
}
