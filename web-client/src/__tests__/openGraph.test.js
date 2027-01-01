// @vitest-environment node
// Open Graph tags in the HTML the server sends (build/openGraph.js).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { openGraphPages, escapeHtml, withTags } from "../../build/openGraph.js";
import * as catalog from "../studio/catalog.js";
import * as addresses from "../studio/core/addresses.js";

const INDEX = readFileSync(fileURLToPath(new URL("../../index.html", import.meta.url)), "utf8");
const BASE = "http://example.test";
const site = { ...catalog, ...addresses };
const { CATALOG, LIBRARY, STUDIO, addressOf } = site;
const pages = Object.fromEntries(openGraphPages(INDEX, site, BASE));

/** The content of <meta property|name="key">. */
function meta(html, key) {
  const m = new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`).exec(html);
  return m?.[1];
}

const sites = (list, section) => list.map((e) => `og/${section}/${e.id}.html`);

test("one page for the site, each section, each visualization, each explanation and each older address", () => {
  expect(Object.keys(pages).sort()).toEqual(
    ["index.html", "og/studio.html", "og/library.html", "og/wiki.html", ...sites(CATALOG.filter((e) => !e.original), "wiki"), ...sites(STUDIO, "studio"), ...sites(LIBRARY, "library"), ...sites(LIBRARY, "studio"), "og/studio/kaleidoscope.html"].sort()
  );
  expect(LIBRARY).toHaveLength(24);
});

test("the site page names the app and uses the Julia set picture", () => {
  const html = pages["index.html"];
  expect(html).toContain("<title>Visualization Playground by Maahyar Azad</title>");
  expect(meta(html, "og:title")).toBe("Visualization Playground by Maahyar Azad");
  expect(meta(html, "og:site_name")).toBe("Visualization Playground");
  expect(meta(html, "og:image")).toBe(`${BASE}/thumbs/julia.webp`);
  expect(meta(html, "og:url")).toBe(`${BASE}/studio`);
  expect(meta(html, "author")).toBe("Maahyar Azad");
  expect(html).toContain('<link rel="icon" type="image/png" href="/logo.png" />');
});

test("the Library has its own title, text and address", () => {
  const html = pages["og/library.html"];
  expect(meta(html, "og:title")).toBe("Library · Visualization Playground");
  expect(meta(html, "og:description")).toMatch(/^24 /);
  expect(meta(html, "og:url")).toBe(`${BASE}/library`);
});

test("the Wiki and its pages have titles, texts and pictures of their own", () => {
  expect(meta(pages["og/wiki.html"], "og:title")).toBe("Wiki · Visualization Playground");
  expect(meta(pages["og/wiki.html"], "og:url")).toBe(`${BASE}/wiki`);
  const html = pages["og/wiki/boids.html"];
  expect(meta(html, "og:title")).toBe("Boids · Wiki · Visualization Playground");
  expect(meta(html, "og:description")).toMatch(/every setting does\. Separation/);
  expect(meta(html, "og:url")).toBe(`${BASE}/wiki/boids`);
  expect(meta(html, "og:image")).toBe(`${BASE}/thumbs/boids.webp`);
});

test.each(CATALOG.map((e) => [e.id, e]))("%s has its own title, summary and picture, at its address and at the older one", (id, e) => {
  const own = pages[`og${addressOf(e)}.html`];
  for (const html of [own, pages[`og/studio/${id}.html`]]) {
    expect(meta(html, "og:title")).toBe(escapeHtml(`${e.name} · Visualization Playground`));
    expect(meta(html, "og:description")).toBe(escapeHtml(e.summary));
    expect(meta(html, "og:image")).toBe(`${BASE}/thumbs/${id}.webp`);
    expect(meta(html, "twitter:image")).toBe(`${BASE}/thumbs/${id}.webp`);
    // Both name the address of today, so that search engines keep one of them.
    expect(meta(html, "og:url")).toBe(BASE + addressOf(e));
    expect(html).toContain(`<link rel="canonical" href="${BASE}${addressOf(e)}" />`);
    // Exactly one title, and the rest of the page (scripts, root) untouched.
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).toContain('<div id="root"></div>');
  }
});

test("the older kaleidoscope's page is the Kaleidoscope's", () => {
  expect(pages["og/studio/kaleidoscope.html"]).toBe(pages["og/studio/kaleidoscope-custom.html"]);
});

test("text is escaped", () => {
  expect(escapeHtml(`a "b" <c> & d`)).toBe("a &quot;b&quot; &lt;c&gt; &amp; d");
});

test("without a public URL the links are relative", () => {
  const html = Object.fromEntries(openGraphPages(INDEX, site, ""))["og/library/julia.html"];
  expect(meta(html, "og:image")).toMatch(/^\/thumbs\//);
  expect(html).not.toContain('rel="canonical"');
});

test("index.html must keep the markers", () => {
  expect(() => withTags("<head><title>x</title></head>", "")).toThrow(/og:start/);
});

test("the logo and site picture exist", () => {
  for (const p of ["../../public/logo.png", "../../public/thumbs/julia.webp"]) {
    expect(() => readFileSync(fileURLToPath(new URL(p, import.meta.url)))).not.toThrow();
  }
});
