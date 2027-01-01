// Every address of the site is made and read here (specs/010-studio-library-wiki/contracts/addresses.md). Visualizations
// with sound live under /studio, all others under /library, and the explanations of both under /wiki. Older addresses
// lead to the new ones, so nothing that was ever linked is lost.
import { CATEGORIES, SOUND_CATEGORY, findEntry } from "../catalog.js";

/** "studio" (with sound) or "library" (without). */
export const sectionOf = (entry) => (entry.category === SOUND_CATEGORY ? "studio" : "library");

/** Where a visualization is: `/library/julia`, or with a link's settings `/library/julia?c=…`. */
export const addressOf = (entry, { payload } = {}) => `/${sectionOf(entry)}/${entry.id}${payload ? `?c=${payload}` : ""}`;

/** Its explanation. A sound version is explained on the page of its original. */
export const wikiAddressOf = (entry) => (entry.original ? `/wiki/${entry.original}#sound` : `/wiki/${entry.id}`);

export const savedAddress = (recordId) => `/studio/saved/${encodeURIComponent(recordId)}`;

const SECTIONS = ["studio", "library", "wiki"];

/** An id that someone typed or cut off ("%E0%A4%A") is unknown, not a fault. */
function decoded(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** "/library/julia/" → { section: "library", rest: "julia" }; null for an address of no section. */
function split(path) {
  const m = /^\/([a-z]+)(?:\/(.*?))?\/*$/.exec(path);
  return m && SECTIONS.includes(m[1]) ? { section: m[1], rest: m[2] ?? "" } : null;
}

const SAVED = "saved/";
/** In "My visualizations" and "Get the app" the rest of the query means nothing. */
const VIEWS = ["mine", "apps"];

/**
 * What an address shows: { page, id, query, category, payload }. `page` is "studio", "library", "wiki", "mine", "apps" or
 * "saved"; `id` is the visualization, the page of the Wiki or the saved record, or null for the section's first page.
 */
export function parseRoute(path, search = "") {
  const { section, rest } = split(path) ?? { section: "studio", rest: "" };
  const params = new URLSearchParams(search);
  const given = params.get("category");
  const category = given !== SOUND_CATEGORY && CATEGORIES.some((c) => c.id === given) ? given : null;
  const route = { page: section, id: rest ? decoded(rest) : null, query: params.get("q") ?? "", category, payload: params.get("c") };
  if (section !== "studio") return route;
  if (rest.startsWith(SAVED)) return { ...route, page: "saved", id: decoded(rest.slice(SAVED.length)) };
  if (!rest && VIEWS.includes(params.get("view"))) return { ...route, page: params.get("view") };
  return route;
}

/**
 * Where an address leads now: { path, search, hash }, the same when it is a present one. Settings and searches are kept.
 * An id that nobody knows leads nowhere: its section says so.
 */
export function leadOn(path, search = "", hash = "") {
  const stay = { path, search, hash };
  const at = split(path);
  if (!at) return stay;
  const route = parseRoute(path, search);

  if (at.section === "wiki") {
    const entry = route.id && findEntry(route.id);
    if (!entry) return stay;
    const [to, part] = wikiAddressOf(entry).split("#");
    return to === `/wiki/${at.rest}` ? stay : { path: to, search, hash: part ? `#${part}` : hash };
  }

  if (route.page === "studio" && !route.id) {
    // The catalog with its search was here until version 1.0.1.
    const params = new URLSearchParams(search);
    if (params.get("category") === SOUND_CATEGORY) return { path: "/studio", search: "", hash };
    return params.get("q") || route.category ? { path: "/library", search, hash } : stay;
  }

  if (route.id && (route.page === "studio" || route.page === "library")) {
    const entry = findEntry(route.id);
    const to = entry && addressOf(entry);
    return !entry || to === `/${at.section}/${at.rest}` ? stay : { path: to, search, hash };
  }
  return stay;
}
