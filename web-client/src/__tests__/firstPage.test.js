// @vitest-environment node
// What /studio loads before its first picture (specs/010-studio-library-wiki/spec.md SC-005): the bundle of a real build.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { build } from "vite";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { VISUALS } from "../studio/visualizations/random/visuals.js";

const LIMIT_KB = 350; // not packed, in 1,000 bytes

let folder;
let chunks;
let listed;
beforeAll(async () => {
  folder = mkdtempSync(path.join(tmpdir(), "dist-first-"));
  vi.stubEnv("NODE_ENV", "production"); // Vitest's "test" would give React's development version
  const { output } = await build({ configFile: "vite.config.js", logLevel: "error", mode: "production", build: { outDir: folder, emptyOutDir: true } });
  vi.unstubAllEnvs();
  chunks = new Map(output.filter((o) => o.type === "chunk").map((c) => [c.fileName, c]));
  listed = JSON.parse(output.find((o) => o.fileName === "boot-assets.json").source).map((a) => a.url.slice(1));
}, 60000);
afterAll(() => rmSync(folder, { recursive: true, force: true }));

/** The chunk that holds a source file. */
const chunkOf = (file) => [...chunks.values()].find((c) => c.moduleIds.some((id) => id.replaceAll("\\", "/").endsWith(`/src/${file}`)));

/** Everything that loads with these chunks. */
function withImports(files) {
  const all = new Set();
  const add = (name) => {
    if (all.has(name)) return;
    all.add(name);
    chunks.get(name).imports.forEach(add);
  };
  files.forEach(add);
  return all;
}
const entry = () => [...chunks.values()].find((c) => c.isEntry).fileName;
const firstPage = () => withImports([entry(), chunkOf("studio/StudioPage.jsx").fileName, chunkOf("studio/visualizations/random/index.js").fileName]);
const kb = (files) => [...files].reduce((sum, name) => sum + Buffer.byteLength(chunks.get(name).code), 0) / 1000;

/** The source file of one of Random's visualizations. */
const SOURCES = Object.fromEntries(VISUALS.map((v) => [v.id, `studio/visualizations/${/visualizations\/([^"'?]+)/.exec(v.load.toString())?.[1]}`]));

test.each(VISUALS.map((v) => v.id))("at most 350 KB of scripts when Random starts with %s", (id) => {
  const chunk = chunkOf(SOURCES[id]);
  expect(chunk, SOURCES[id]).toBeDefined();
  const files = withImports([...firstPage(), chunk.fileName]);
  const size = kb(files);
  console.log(`[first page] ${id}: ${size.toFixed(0)} KB in ${files.size} files`);
  expect(size).toBeLessThanOrEqual(LIMIT_KB);
});

test("the Library, the Wiki, the Playground and the visualizations wait until they are needed", () => {
  const sources = [...firstPage()].flatMap((name) => chunks.get(name).moduleIds).map((id) => id.replaceAll("\\", "/").replace(/^.*\/src\//, ""));
  expect(sources).toContain("studio/pages/StudioStage.jsx");
  expect(sources).toContain("studio/visualizations/random/instance.js");
  for (const file of ["studio/pages/LibraryPage.jsx", "studio/pages/WikiPage.jsx", "App.jsx", ...Object.values(SOURCES)]) expect(sources).not.toContain(file);
  expect(sources.filter((s) => s.startsWith("studio/wiki/") && s !== "studio/wiki/index.js")).toEqual([]);
});

test("the start screen waits for exactly these scripts", () => {
  expect(listed.filter((f) => f.endsWith(".js")).sort()).toEqual([...firstPage()].sort());
});
