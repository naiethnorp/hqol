// Site registry: add a new site by importing its adapter here.
import nhentai from "./nhentai.js";
import hentainexus from "./hentainexus.js";
import koakuma from "./koakuma.js";

export const sites = [nhentai, hentainexus, koakuma];

export function findSite(loc) {
  return sites.find((s) => s.match(loc)) || null;
}
