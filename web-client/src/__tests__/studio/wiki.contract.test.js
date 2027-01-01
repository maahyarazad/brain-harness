// The Wiki's texts (specs/010-studio-library-wiki/contracts/wiki-page.md § 3): every visualization has a page, and every
// setting and preset of its panel a text of its own.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { CATALOG } from "../../studio/catalog.js";
import { wikiAddressOf } from "../../studio/core/addresses.js";
import { WIKI } from "../../studio/wiki/index.js";
import { MOVES, presetsOf, settingsOf, SHARED, withSound } from "../../studio/wiki/shared.js";

const FOLDER = path.resolve("src/studio/wiki");
const PAGES = CATALOG.filter((e) => !e.original);

test("28 pages in the order of the catalog, each in a file of its own", () => {
  expect(WIKI.map((w) => w.id)).toEqual(PAGES.map((e) => e.id));
  expect(WIKI).toHaveLength(28);
  const files = readdirSync(FOLDER).filter((f) => !["index.js", "shared.js"].includes(f));
  expect(files.sort()).toEqual(WIKI.map((w) => `${w.id}.js`).sort());
});

test("every visualization has a page", () => {
  const ids = WIKI.map((w) => w.id);
  for (const e of CATALOG) expect(ids).toContain(wikiAddressOf(e).replace(/^\/wiki\//, "").split("#")[0]);
});

describe.each(PAGES.map((e) => [e.id, e]))("%s", (id, entry) => {
  const load = async () => [(await entry.load()).default, await WIKI.find((w) => w.id === id).load()];

  test("says what it is, what to look for and what to try", async () => {
    const [module, page] = await load();
    expect(page.idea.length).toBeGreaterThanOrEqual(1);
    expect(page.idea.length).toBeLessThanOrEqual(4);
    expect(page.idea.join(" ").length).toBeGreaterThan(250);
    expect(page.look.length).toBeGreaterThan(60);
    expect(page.tryThis.length).toBeGreaterThanOrEqual(2);
    expect(page.tryThis.length).toBeLessThanOrEqual(5);
    // Whoever can play with it is told how, in the Wiki and with one line under the picture
    expect(Boolean(page.controls?.length)).toBe(module.interactive);
    expect(Boolean(entry.controls)).toBe(module.interactive);
  });

  test("every setting and preset has a text, and no text is left over", async () => {
    const [module, page] = await load();
    const settings = settingsOf(module, page);
    const presets = presetsOf(module, page);
    for (const { name, text } of [...settings, ...presets]) expect(`${name}: ${(text ?? "").length >= 20}`).toBe(`${name}: true`);
    expect(settings.map((s) => s.key)).toEqual(expect.arrayContaining(Object.keys(page.settings ?? {})));
    expect(presets.map((p) => p.id)).toEqual(expect.arrayContaining(Object.keys(page.presets ?? {})));
  });
});

describe.each(CATALOG.filter((e) => e.original).map((e) => [e.id, e]))("%s, on the page of its original", (_, entry) => {
  const load = async () => [(await entry.load()).default, await WIKI.find((w) => w.id === entry.original).load()];

  test("says what music does to it, in every range and in silence", async () => {
    const [module, page] = await load();
    expect([1, 2]).toContain(page.sound.idea.length);
    expect(Object.keys(page.sound.moves)).toEqual(MOVES.map(([key]) => key));
    for (const text of Object.values(page.sound.moves)) expect(text.length).toBeGreaterThan(20);
    expect(entry.controls).toMatch(/Press Microphone/);
    expect(module.name).toBe(entry.name);
  });

  test("every setting and preset has a text, and no text is left over", async () => {
    const [module, page] = await load();
    const texts = withSound(page);
    for (const { name, text } of [...settingsOf(module, texts), ...presetsOf(module, texts)]) expect(`${name}: ${(text ?? "").length >= 20}`).toBe(`${name}: true`);
    expect(settingsOf(module, texts).map((s) => s.key)).toEqual(expect.arrayContaining(Object.keys(page.sound.settings ?? {})));
    expect(module.presets.map((p) => p.id)).toEqual(expect.arrayContaining(Object.keys(page.sound.presets ?? {})));
  });
});

test("only the seven pages have a part about sound", async () => {
  const pages = await Promise.all(WIKI.map(async (w) => [w.id, await w.load()]));
  expect(pages.filter(([, p]) => p.sound).map(([id]) => id).sort()).toEqual(CATALOG.flatMap((e) => e.original ?? []).sort());
});

test("every shared text is used by several pages", async () => {
  const used = { settings: new Map(), presets: new Map() };
  const count = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  for (const e of CATALOG) {
    const module = (await e.load()).default;
    const own = await WIKI.find((w) => w.id === (e.original ?? e.id)).load();
    const page = e.original ? withSound(own) : own;
    for (const { key } of settingsOf(module, page)) if (!page.settings?.[key]) count(used.settings, key);
    for (const { id } of presetsOf(module, page)) if (!page.presets?.[id]) count(used.presets, id);
  }
  for (const kind of ["settings", "presets"]) for (const key of Object.keys(SHARED[kind])) expect(`${key} ${used[kind].get(key) > 1}`).toBe(`${key} true`);
});

test("no page says by itself where the sound is analysed, or uses a name or a rule of the past", () => {
  for (const file of readdirSync(FOLDER).filter((f) => f !== "index.js")) {
    const text = readFileSync(path.join(FOLDER, file), "utf8").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "");
    for (const wrong of [/\bserver\b/i, /\bdevice\b/i, /\bbrowser\b/i, /voice only/i, /Kaleidoscope custom/i, /\bcatalog\b/i, /https?:/]) expect(`${file} ${wrong.exec(text)?.[0]}`).toBe(`${file} undefined`);
  }
});
