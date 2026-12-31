// @vitest-environment node
// Each app module really takes the place of the website's (specs/008-csharp-maui/contracts/app-web-build.md
// § Swapped modules, T061). The build also runs its own check.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { build } from "vite";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { SWAPS } from "../../../build/appBuild.js";

let folder;
let modules;
beforeAll(async () => {
  folder = mkdtempSync(path.join(tmpdir(), "dist-app-"));
  vi.stubEnv("NODE_ENV", "production"); // Vitest's "test" would give React's development version
  const { output } = await build({ configFile: "vite.app.config.js", logLevel: "error", mode: "production", build: { outDir: folder, emptyOutDir: true } });
  vi.unstubAllEnvs();
  const src = path.resolve("src").replaceAll("\\", "/") + "/";
  modules = new Set(output.flatMap((chunk) => chunk.moduleIds ?? []).map((id) => id.replaceAll("\\", "/").replace(src, "")));
}, 60000);
afterAll(() => rmSync(folder, { recursive: true, force: true }));

test.each(Object.entries(SWAPS))("%s → %s", async (website, app) => {
  const [a, b] = await Promise.all([import(`../../${website}`), import(`../../${app}`)]);
  expect(Object.keys(b)).toEqual(expect.arrayContaining(Object.keys(a)));
  expect(modules).toContain(app);
  expect(modules).not.toContain(website);
});

test("the website's connection, worklet and chat are not in the app", () => {
  for (const name of ["studio/audio/fftClient.js", "studio/audio/syncClock.js", "studio/audio/resampler.js", "api.js"]) expect(modules).not.toContain(name);
  expect(modules).toContain("studio/StudioPage.jsx");
});

test("nothing of the website's downloads is in the app", () => {
  for (const name of ["studio/components/Downloads.jsx", "studio/components/downloads.css", "studio/core/downloadAddress.js", "studio/downloads.json"]) expect(modules).not.toContain(name);
});

test("without FFTW the app's texts do not name it", async () => {
  const texts = async () => {
    vi.resetModules();
    return Object.values(await import("../../app/wording.js")).filter((t) => typeof t === "string");
  };
  expect((await texts()).filter((t) => t.includes("FFTW"))).toHaveLength(5);
  vi.stubEnv("VITE_USE_FFTW", "false");
  const without = await texts();
  vi.unstubAllEnvs();
  expect(without.join()).not.toMatch(/fftw|undefined/i);
  expect(without).toContain("The app splits the sound into frequencies, on this device. Nothing is sent or stored.");
});

test("the app starts the bridge before the studio, which is loaded later", () => {
  const html = readFileSync(path.join(folder, "index.html"), "utf8");
  const entry = readFileSync(path.join(folder, html.match(/<script type="module"[^>]* src="\/([^"]+)"/)[1]), "utf8");
  expect(entry).toContain("HybridWebViewMessageReceived");
  expect(entry).toContain("import(");
});
