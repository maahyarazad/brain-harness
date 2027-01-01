// Open Graph and Twitter Card tags, written into the HTML the server sends.
//
// The app is a single-page app, so link previews (Slack, X, iMessage, LinkedIn…)
// only see static HTML: they don't run JavaScript. At build time this writes the
// site-wide tags into dist/index.html, plus one page per address under dist/og/:
// og/studio.html and og/library.html for the sections, and og/library/<id>.html or
// og/studio/<id>.html with each visualization's name, summary and picture, and the same
// under og/wiki/ for its explanation. The addresses
// of version 1.0.1 have pages too, which name the new address as the canonical one
// (specs/010-studio-library-wiki/contracts/addresses.md). The server sends og<address>.html
// for an address when there is one (server/Site/SiteEndpoints.cs), else the site-wide tags.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { APP_NAME, APP_TITLE, APP_DESCRIPTION, AUTHOR, LOGO_PATH, SITE_IMAGE_PATH, pageTitle } from "../src/site.js";

const START = "<!--og:start-->";
const END = "<!--og:end-->";

export const escapeHtml = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** `base` + `p` as an absolute URL when a base is known (link previews need one). */
const abs = (base, p) => (base ? base.replace(/\/+$/, "") + p : p);

/** The <head> tags for one page. */
export function headTags({ title, description, pagePath, imagePath, imageAlt, baseUrl }) {
  const e = escapeHtml;
  const image = abs(baseUrl, imagePath);
  const url = abs(baseUrl, pagePath);
  return [
    `<title>${e(title)}</title>`,
    `<meta name="description" content="${e(description)}" />`,
    `<meta name="author" content="${e(AUTHOR)}" />`,
    `<link rel="icon" type="image/png" href="${LOGO_PATH}" />`,
    `<link rel="apple-touch-icon" href="${LOGO_PATH}" />`,
    baseUrl ? `<link rel="canonical" href="${e(url)}" />` : null,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${e(APP_NAME)}" />`,
    `<meta property="og:title" content="${e(title)}" />`,
    `<meta property="og:description" content="${e(description)}" />`,
    `<meta property="og:url" content="${e(url)}" />`,
    `<meta property="og:image" content="${e(image)}" />`,
    `<meta property="og:image:type" content="image/webp" />`,
    `<meta property="og:image:width" content="320" />`,
    `<meta property="og:image:height" content="240" />`,
    `<meta property="og:image:alt" content="${e(imageAlt)}" />`,
    `<meta name="twitter:card" content="summary" />`,
    `<meta name="twitter:title" content="${e(title)}" />`,
    `<meta name="twitter:description" content="${e(description)}" />`,
    `<meta name="twitter:image" content="${e(image)}" />`,
  ]
    .filter(Boolean)
    .join("\n    ");
}

export const siteTags = (baseUrl) =>
  headTags({
    title: APP_TITLE,
    description: APP_DESCRIPTION,
    pagePath: "/studio",
    imagePath: SITE_IMAGE_PATH,
    imageAlt: "The Julia set, one of the visualizations",
    baseUrl,
  });

export const libraryTags = (baseUrl, count) =>
  headTags({
    title: pageTitle("Library"),
    description: `${count} live visualizations of numbers, fractals, simulations and algorithms. Search them, run them, and change their settings.`,
    pagePath: "/library",
    imagePath: SITE_IMAGE_PATH,
    imageAlt: "The Julia set, one of the visualizations",
    baseUrl,
  });

export const wikiTags = (baseUrl) =>
  headTags({
    title: pageTitle("Wiki"),
    description: "How each visualization works, what to look for, and what every setting does.",
    pagePath: "/wiki",
    imagePath: SITE_IMAGE_PATH,
    imageAlt: "The Julia set, one of the visualizations",
    baseUrl,
  });

/** The tags of a visualization, or with `explained` of its page in the Wiki. */
export function vizTags(entry, pagePath, baseUrl, { explained = false } = {}) {
  return headTags({
    title: pageTitle(explained ? `${entry.name} · Wiki` : entry.name),
    description: explained ? `How it works, what to look for, and what every setting does. ${entry.summary}` : entry.summary,
    pagePath,
    imagePath: `/thumbs/${entry.id}.webp`,
    imageAlt: `A sample picture of ${entry.name}`,
    baseUrl,
  });
}

/** Replaces the tags between the og markers (and the markers' <title>) in an HTML page. */
export function withTags(html, tags) {
  const a = html.indexOf(START);
  const b = html.indexOf(END);
  if (a < 0 || b < a) throw new Error(`index.html needs ${START} … ${END} in its <head>`);
  return html.slice(0, a + START.length) + "\n    " + tags + "\n    " + html.slice(b);
}

/**
 * Every page to write: [path under dist, html]. Until version 1.0.1 every visualization was under /studio.
 * `site`: what studio/catalog.js and studio/core/addresses.js export.
 */
export function openGraphPages(html, { CATALOG, LIBRARY, MOVED, findEntry, addressOf, wikiAddressOf }, baseUrl) {
  const page = (address, tags) => [`og${address}.html`, withTags(html, tags)];
  const viz = (e, address = addressOf(e)) => page(address, vizTags(e, addressOf(e), baseUrl));
  return [
    ["index.html", withTags(html, siteTags(baseUrl))],
    page("/studio", siteTags(baseUrl)),
    page("/library", libraryTags(baseUrl, LIBRARY.length)),
    page("/wiki", wikiTags(baseUrl)),
    ...CATALOG.map((e) => viz(e)),
    ...CATALOG.filter((e) => !e.original).map((e) => page(wikiAddressOf(e), vizTags(e, wikiAddressOf(e), baseUrl, { explained: true }))),
    ...LIBRARY.map((e) => viz(e, `/studio/${e.id}`)),
    ...[...MOVED].map(([id, now]) => viz(findEntry(now), `/studio/${id}`)),
  ];
}

/**
 * Vite plugin. The site tags go into index.html in dev and build; the build also
 * writes the per-visualization pages. PUBLIC_URL (set by the deploy workflow)
 * makes the URLs absolute, which link previews require.
 */
export function openGraph() {
  let outDir;
  const baseUrl = () => process.env.PUBLIC_URL || "";
  return {
    name: "open-graph-pages",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    transformIndexHtml(html) {
      return withTags(html, siteTags(baseUrl()));
    },
    async closeBundle() {
      if (!outDir) return;
      let html;
      try {
        html = await readFile(path.join(outDir, "index.html"), "utf8");
      } catch {
        return; // not a client build (e.g. tests)
      }
      // Resolved at run time: a literal path here would make the bundling of vite.config.js follow the catalog into
      // every visualization, and the dunes' shaders are imported with Vite's ?raw suffix, which only Vite can load.
      const load = (file) => import(/* @vite-ignore */ new URL(file, import.meta.url).href);
      const site = { ...(await load("../src/studio/catalog.js")), ...(await load("../src/studio/core/addresses.js")) };
      if (!baseUrl()) this.warn("PUBLIC_URL is not set: Open Graph URLs are relative, so link previews may not show the picture.");
      for (const [file, page] of openGraphPages(html, site, baseUrl())) {
        const out = path.join(outDir, file);
        await mkdir(path.dirname(out), { recursive: true });
        await writeFile(out, page);
      }
    },
  };
}
