// @vitest-environment node
// specs/008-csharp-maui/contracts/app-web-build.md: the plugin's page and the check on the finished build (T056).
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { appLicences, appPage, CONTENT_POLICY, expectedFiles, withAppHead } from "../../../build/appBuild.js";
import { checkAppBuild, checkText, FORBIDDEN } from "../../../build/checkAppBuild.js";

describe("the page", () => {
  const html = withAppHead(appPage(readFileSync("index.html", "utf8")));

  test("has the app's title and entry, and nothing of Google's", () => {
    expect(html.match(/<title>.*<\/title>/g)).toEqual(["<title>Visualization Playground</title>"]);
    expect(html).toContain('<script type="module" src="/src/app/main.jsx"></script>');
    expect(html).toContain('<div id="root"></div>');
    expect(html).not.toMatch(/google|gtag|dataLayer|og:/i);
    expect(html.match(/<script/g)).toHaveLength(2);
  });

  test("begins with the content policy, then MAUI's script", () => {
    const head = html.slice(html.indexOf("<head>") + 6).trimStart();
    expect(head.startsWith(`<meta http-equiv="Content-Security-Policy" content="${CONTENT_POLICY}" />`)).toBe(true);
    expect(html.indexOf("hybridwebview.js")).toBeLessThan(html.indexOf("charset"));
  });

  test("a page that looks different stops the build", () => {
    expect(() => appPage("<html></html>")).toThrow(/main\.jsx/);
    expect(() => withAppHead("<html></html>")).toThrow(/head/);
  });
});

test("the catalog and the fonts that must be there", () => {
  const { ids, fonts } = expectedFiles();
  expect(ids).toHaveLength(35);
  expect(new Set(ids).size).toBe(35);
  expect(fonts).toBeGreaterThan(0);
});

test("the licences: FFTW's are left out for an app without FFTW", () => {
  const text = readFileSync("../app/licences.txt", "utf8").replaceAll("\r\n", "\n");
  const titles = (t) => [...t.matchAll(/^={100}\n(.+)\n={100}$/gm)].map((m) => m[1]);
  expect(appLicences(text, true)).toBe(text);
  const without = appLicences(text.replaceAll("\n", "\r\n"), false);
  expect(without).not.toMatch(/fftw/i);
  expect(titles(without)).toEqual(titles(text).slice(1));
  expect(() => appLicences("nothing", false)).toThrow(/FFTW/);
});

describe("the check", () => {
  let folder;
  const expected = { ids: ["julia"], fonts: 1 };
  const write = (file, text = "") => {
    mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
    writeFileSync(path.join(folder, file), text);
  };
  beforeEach(() => {
    folder = mkdtempSync(path.join(tmpdir(), "app-build-"));
    write("index.html", "<title>x</title>");
    write("licences.txt", "Everybody may, see https://example.com. It runs in the browser.");
    write("assets/a.js", 'const a = "https://visualization-playground.space"; const ns = "http://www.w3.org/2000/svg"; const t = "the table is a tablet";');
    write("assets/a.woff2");
    write("thumbs/julia.webp");
  });
  afterEach(() => rmSync(folder, { recursive: true }));

  test("a clean build", () => expect(checkAppBuild(folder, expected)).toEqual([]));

  test.each(FORBIDDEN)("finds %s in any capitalisation", (phrase) => {
    write("assets/b.js", `"x ${phrase.toUpperCase()}."`);
    expect(checkAppBuild(folder, expected)).toEqual([`assets/b.js contains "${phrase}"`]);
  });

  test("finds them in a page of the Wiki as well, which is loaded on demand", () => {
    write("assets/boids-12345678.js", "export default { sound: { path: `The sound is analysed on the server.` } };");
    expect(checkAppBuild(folder, expected)).toEqual([`assets/boids-12345678.js contains "the server"`]);
  });

  test.each(["https://example.com/a", "wss://visualization-playground.space.evil.example", "http://visualization-playground.space"])("finds the address %s", (address) => {
    expect(checkText("a.js", `fetch("${address}")`)).toEqual([`a.js contains the address ${address}`]);
  });

  test("finds the website's files and missing ones", () => {
    write("og/studio.html");
    write("boot-assets.json", "[]");
    write("assets/capture.worklet-12345678.js");
    rmSync(path.join(folder, "thumbs/julia.webp"));
    rmSync(path.join(folder, "assets/a.woff2"));
    rmSync(path.join(folder, "licences.txt"));
    expect(checkAppBuild(folder, expected).sort()).toEqual([
      "1 fonts were expected, 0 are there",
      "assets/capture.worklet-12345678.js belongs to the website",
      "boot-assets.json belongs to the website",
      "licences.txt is missing",
      "og/studio.html belongs to the website",
      "thumbs/julia.webp is missing",
    ]);
  });
});
