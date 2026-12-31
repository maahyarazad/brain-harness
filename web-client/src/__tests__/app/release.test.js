// @vitest-environment node
// app/release.mjs, which writes the list of the downloads on the website (specs/008-csharp-maui/tasks.md T150).
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { check, choose, collect, copyCommands, publishedList, release } from "../../../../app/release.mjs";
import { downloadAddress } from "../../studio/core/downloadAddress.js";

const P = "VisualizationPlayground-1.0.0";
const FREE = [`${P}-without-fftw-windows-x64.msi`, `${P}-without-fftw-windows-x64.zip`, `${P}-without-fftw.apk`, `${P}-without-fftw-mac.dmg`];
const WITH = FREE.map((name) => name.replace("-without-fftw", ""));
const names = (chosen) => chosen.files.map((f) => f.name);
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

describe("which packages", () => {
  test("those without FFTW, in the order of the page", () => {
    const chosen = choose([...WITH, ...FREE].reverse(), "1.0.0", false);
    expect(names(chosen)).toEqual(FREE);
    expect(chosen.files.map((f) => `${f.system} ${f.kind} ${f.version}`)).toEqual(["windows installer 1.0.0", "windows zip 1.0.0", "android apk 1.0.0", "mac dmg 1.0.0"]);
    expect(chosen.missing).toEqual([]);
  });

  test("those with FFTW only when asked for", () => {
    expect(names(choose([...WITH, ...FREE], "1.0.0", true))).toEqual(WITH);
    expect(names(choose(FREE, "1.0.0", true))).toEqual([]);
  });

  test("never one with the key for tests, for an iPhone, of another version or with another name", () => {
    const others = [`${P}-without-fftw-test-key.apk`, `${P}-test-key.apk`, `${P}-without-fftw.ipa`, "VisualizationPlayground-1.0.01-without-fftw.apk", "VisualizationPlayground-1x0.0-without-fftw.apk", `${P}-without-fftw-windows-x64`, `x${FREE[0]}`, `${FREE[0]}.part`];
    for (const withFftw of [false, true]) expect(names(choose(others, "1.0.0", withFftw))).toEqual([]);
  });

  test("says why there is none", () => {
    const why = (list, withFftw = false) => Object.fromEntries(choose(list, "1.0.0", withFftw).missing.map((m) => [m.kind, m.why]));
    expect(why([WITH[0], `${P}-test-key.apk`, `${P}-without-fftw-test-key.apk`])).toEqual({
      installer: "there is only one with FFTW inside. Make one with app/pack.ps1 windows -WithoutFftw",
      zip: "app/packages/ has none for version 1.0.0",
      apk: "there is only one signed with the key for tests, which nobody could update",
      dmg: "app/packages/ has none for version 1.0.0",
    });
    expect(why([FREE[0]], true).installer).toBe("there is only one without FFTW");
  });
});

describe("the list", () => {
  let packages;
  const write = (name, text = name) => writeFileSync(path.join(packages, name), text);
  const run = (o = {}) => release({ packages, version: "1.0.0", before: [], withFftw: false, ...o });
  beforeEach(() => {
    packages = mkdtempSync(path.join(tmpdir(), "packages-"));
  });
  afterEach(() => rmSync(packages, { recursive: true }));

  test("has the size and the SHA-256 of each file", async () => {
    FREE.forEach((name) => write(name));
    const { list, added } = await run();
    expect(list[0]).toEqual({ system: "windows", kind: "installer", version: "1.0.0", name: FREE[0], bytes: FREE[0].length, sha256: sha256(FREE[0]) });
    expect(list.map((f) => f.name)).toEqual(FREE);
    expect(added).toEqual(list);
  });

  test("keeps the systems without a new package, so that the Mac can follow", async () => {
    FREE.slice(0, 3).forEach((name) => write(name));
    const { list: before } = await run();
    FREE.slice(0, 3).forEach((name) => rmSync(path.join(packages, name)));
    write(FREE[3]);
    const { list, added } = await run({ before });
    expect(list.map((f) => f.name)).toEqual(FREE);
    expect(added.map((f) => f.name)).toEqual([FREE[3]]);
  });

  test("a new version takes the place of the old one", async () => {
    FREE.forEach((name) => write(name));
    const { list: before } = await run();
    write("VisualizationPlayground-1.0.1-without-fftw.apk");
    const { list } = await run({ before, version: "1.0.1" });
    expect(list.map((f) => `${f.kind} ${f.version}`)).toEqual(["installer 1.0.0", "zip 1.0.0", "apk 1.0.1", "dmg 1.0.0"]);
  });

  test("a published file never changes", async () => {
    write(FREE[2]);
    const { list: before } = await run();
    expect((await run({ before })).added).toEqual([]);
    write(FREE[2], "built again");
    await expect(run({ before })).rejects.toThrow(/without-fftw\.apk is published already, with other content\. .*ApplicationDisplayVersion/s);
  });

  test("nothing to offer is an error", async () => {
    await expect(run()).rejects.toThrow(/no package/i);
  });
});

const SITE = "https://visualization-playground.space";

describe("what the website offers already", () => {
  const get = (...answer) => vi.fn(async () => new Response(...answer));

  test("comes from the live website", async () => {
    const online = get(JSON.stringify([{ name: "a" }]));
    expect(await publishedList(online)).toEqual([{ name: "a" }]);
    expect(online.mock.calls[0][0]).toBe(`${SITE}/downloads/downloads.json`);
  });

  test("no list there: nothing is published yet", async () => {
    expect(await publishedList(get("", { status: 404 }))).toEqual([]);
  });

  // An empty list in place of an unknown one would take the other systems off the website
  test.each([
    ["the server's error", get("", { status: 502 }), /status 502/],
    ["a page", get("<!doctype html>"), /not a list/],
    ["something else than a list", get("{}"), /not a list/],
    ["no network", vi.fn(async () => Promise.reject(new TypeError("fetch failed"))), /cannot be reached: fetch failed/],
  ])("%s stops the script", async (_, online, message) => {
    await expect(publishedList(online)).rejects.toThrow(message);
  });
});

describe("the folder to copy", () => {
  let packages;
  let folder;
  beforeEach(() => {
    packages = mkdtempSync(path.join(tmpdir(), "packages-"));
    folder = path.join(packages, "website");
  });
  afterEach(() => rmSync(packages, { recursive: true }));

  test("has the new packages and the whole list, and nothing of the last time", () => {
    const entry = (name) => ({ system: "windows", kind: "zip", version: "1.0.0", name, bytes: 1, sha256: "a" });
    mkdirSync(folder);
    writeFileSync(path.join(folder, "VisualizationPlayground-0.9.0-without-fftw.apk"), "old");
    writeFileSync(path.join(folder, "notes.txt"), "the owner's");
    writeFileSync(path.join(packages, FREE[0]), "new");
    const list = [entry(FREE[0]), entry(FREE[2])];
    collect({ packages, folder, list, added: [list[0]] });
    expect(readdirSync(folder).sort()).toEqual([FREE[0], "downloads.json", "notes.txt"].sort());
    expect(readFileSync(path.join(folder, FREE[0]), "utf8")).toBe("new");
    expect(JSON.parse(readFileSync(path.join(folder, "downloads.json"), "utf8"))).toEqual(list);
  });
});

test("the commands copy the packages first, and the list after them", () => {
  const commands = copyCommands([{ name: FREE[0] }, { name: FREE[2] }]);
  const on = "ubuntu@13.63.233.210", there = "/var/www/brain-harness/downloads";
  expect(commands).toEqual([
    `ssh -i "<your-key.pem>" ${on} "mkdir -p ${there}"`,
    `scp -i "<your-key.pem>" "app/packages/website/${FREE[0]}" "app/packages/website/${FREE[2]}" ${on}:${there}/`,
    `scp -i "<your-key.pem>" "app/packages/website/downloads.json" ${on}:${there}/`,
    `ssh -i "<your-key.pem>" ${on} "chmod -R a+rX ${there}"`,
  ]);
  expect(copyCommands([]).filter((c) => c.startsWith("scp"))).toEqual([commands[2]]);
});

test("--check compares what can really be downloaded", async () => {
  const file = (name, text) => ({ system: "windows", kind: "zip", version: "1.0.0", name, bytes: text.length, sha256: sha256(text) });
  const list = [file("good.zip", "good"), file("other.zip", "wanted"), file("longer.zip", "short"), file("gone.zip", "gone")];
  const online = { "good.zip": "good", "other.zip": "wantex", "longer.zip": "shorter" };
  const get = vi.fn(async (address) => {
    const text = online[address.split("/").at(-1)];
    return text === undefined ? new Response("", { status: 404 }) : new Response(text);
  });
  expect(await check(list, get)).toEqual(["other.zip has another SHA-256 than the list", "longer.zip has 7 bytes instead of 5", "gone.zip cannot be downloaded: status 404"]);
  expect(get.mock.calls.map(([address]) => address)).toEqual(list.map((f) => SITE + downloadAddress(f)));
  expect(downloadAddress(list[0])).toBe("/downloads/good.zip");
});
