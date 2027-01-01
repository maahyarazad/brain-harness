// specs/008-csharp-maui/contracts/app-web-build.md § host.js: on the website everything is as it was.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { IN_APP, copyText, keepAwake, pickSettingsFile, saveFile, shareOrigin } from "../../../studio/core/host.js";
import { downloadBlob, downloadPng, exportSaved } from "../../../studio/core/exportFile.js";
import { buildShareUrl } from "../../../studio/core/shareLink.js";

let clicks;
beforeEach(() => {
  vi.useFakeTimers();
  clicks = [];
  URL.createObjectURL = vi.fn(() => "blob:made");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () {
    clicks.push({ href: this.href, download: this.download, inPage: this.isConnected });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete URL.createObjectURL;
  delete URL.revokeObjectURL;
});

test("a file is a download link, clicked at once and released a second later", async () => {
  const blob = new Blob(["x"]);
  const result = saveFile(blob, "a.png");
  expect(clicks).toEqual([{ href: "blob:made", download: "a.png", inPage: true }]); // before any waiting: still inside the visitor's click
  expect(document.querySelector("a")).toBeNull();
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1000);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:made");
  expect(await result).toEqual({ ok: true, message: null }); // nothing to show
});

test("every way to save gives that result", async () => {
  const nothing = { ok: true, message: null };
  expect(await downloadBlob(new Blob(["x"]), "a.bin")).toEqual(nothing);
  expect(await exportSaved([{ name: "My Julia", config: {} }])).toEqual(nothing);
  expect(await downloadPng({ toBlob: (done) => done(new Blob(["png"])) }, "julia")).toEqual(nothing);
  expect(await downloadPng({ toBlob: (done) => done(null) }, "julia")).toBeNull();
  expect(clicks.map((c) => c.download)).toEqual(["a.bin", "my-julia.vizstudio.json", expect.stringMatching(/^julia-\d{8}-\d{6}\.png$/)]);
});

test("links have the page's own address, and the clipboard is the browser's", async () => {
  expect(shareOrigin()).toBe(window.location.origin);
  expect(buildShareUrl("julia", "1.x")).toBe(`${window.location.origin}/library/julia?c=1.x`);
  const writeText = vi.fn().mockResolvedValue();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  await copyText("hello");
  expect(writeText).toHaveBeenCalledWith("hello");
  vi.stubGlobal("navigator", {}); // no clipboard on an insecure page: a rejection, which shows the link instead
  await expect(copyText("hello")).rejects.toThrow();
  vi.unstubAllGlobals();
});

test("the rest is only for the app", () => {
  expect(IN_APP).toBe(false);
  expect(pickSettingsFile).toBeNull();
  expect(keepAwake(true)).toBeUndefined();
});
