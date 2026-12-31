// specs/008-csharp-maui/contracts/app-bridge.md § Files, § Clipboard, picker, screen; app-web-build.md § wording.js (T058).
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { installApp, removeApp, startPage } from "./fakeApp.js";

let app;
beforeEach(() => (app = installApp()));
afterEach(() => {
  removeApp();
  delete window.AppFiles;
});

const load = async (platform) => {
  await startPage(app, { platform });
  return import("../../app/host.js");
};
const until = (check) => vi.waitFor(() => expect(check()).toBeTruthy(), { interval: 1 });

/** An app that takes files. `spoil(message)` may answer something else and return true. */
function saver(spoil = () => false) {
  const files = new Map();
  app.onMessage = (m) => {
    if (spoil(m)) return;
    queueMicrotask(() => {
      if (m.t === "file.start") {
        files.set(m.id, []);
        app.say({ t: "file.next", id: m.id, index: 0 });
      } else if (m.t === "file.piece") {
        files.get(m.id).push(Uint8Array.from(atob(m.data), (c) => c.charCodeAt(0)));
        app.say({ t: "file.next", id: m.id, index: m.index + 1 });
      } else if (m.t === "file.end") app.say({ t: "done", id: m.id, ok: true, where: "Videos\\Visualization Playground" });
      else if (m.t === "file.cancel") app.say({ t: "done", id: m.id, ok: false, error: "cancelled" });
    });
  };
  return files;
}

test("a large file goes in pieces of 786,432 bytes, one after the other", async () => {
  const { saveFile, PIECE_BYTES } = await load();
  expect(PIECE_BYTES).toBe(786432);
  const files = saver();
  const bytes = Uint8Array.from({ length: PIECE_BYTES * 2 + 10 }, (_, i) => (i * 7) % 251);
  const progress = [];
  const result = await saveFile(new Blob([bytes], { type: "video/mp4" }), "a.mp4", { onProgress: (f) => progress.push(f) });

  expect(result).toEqual({ ok: true, message: "Saved to Videos\\Visualization Playground." });
  const [id] = files.keys();
  expect(app.of("file.start")).toEqual([{ t: "file.start", id, name: "a.mp4", type: "video/mp4", size: bytes.length }]);
  expect(app.of("file.piece").map((m) => m.index)).toEqual([0, 1, 2]);
  expect(files.get(id).map((p) => p.length)).toEqual([PIECE_BYTES, PIECE_BYTES, 10]);
  expect(Buffer.concat(files.get(id)).equals(Buffer.from(bytes))).toBe(true);
  expect(app.of("file.end")).toEqual([{ t: "file.end", id }]);
  expect(progress[0]).toBe(0);
  expect(progress.at(-1)).toBe(1);
  expect(progress).toEqual([...progress].sort((a, b) => a - b));
});

test("nothing is sent before the app asks, and an empty file has no piece", async () => {
  const { saveFile } = await load();
  const saving = saveFile(new Blob(["hello"]), "a.json");
  await new Promise((r) => setTimeout(r, 20));
  expect(app.of("file.piece")).toEqual([]);
  const { id } = app.of("file.start")[0];
  app.say({ t: "file.next", id: id + 1, index: 0 }); // another file's
  app.say({ t: "file.next", id, index: 0 });
  await until(() => app.of("file.piece").length);
  expect(app.of("file.piece")).toEqual([{ t: "file.piece", id, index: 0, data: "aGVsbG8=" }]);
  app.say({ t: "done", id, ok: true });
  expect(await saving).toEqual({ ok: true, message: "Saved." });

  saver();
  expect((await saveFile(new Blob([]), "b.json")).ok).toBe(true);
  expect(app.of("file.piece")).toHaveLength(1);
});

test("two files at once do not mix", async () => {
  const { saveFile } = await load();
  const files = saver();
  await Promise.all([saveFile(new Blob(["one"]), "1"), saveFile(new Blob(["two"]), "2")]);
  expect([...files.values()].map((p) => Buffer.concat(p).toString())).toEqual(["one", "two"]);
});

test("cancelling ends it", async () => {
  const { saveFile } = await load();
  saver();
  const stop = new AbortController();
  const saving = saveFile(new Blob([new Uint8Array(3_000_000)]), "a.mp4", { signal: stop.signal });
  await until(() => app.of("file.piece").length);
  stop.abort();
  expect(await saving).toEqual({ ok: false, message: "Not saved: it was cancelled." });
  expect(app.of("file.end")).toEqual([]);
  expect((await saveFile(new Blob(["x"]), "a", { signal: stop.signal })).ok).toBe(false);
  expect(app.of("file.start")).toHaveLength(1);
});

test.each([
  ["no-space", "Not saved: there isn't enough free space on this device."],
  ["denied", "Not saved: the app may not save files. Allow it in the system's settings, then try again."],
  ["write-failed", "The file couldn't be saved."],
  ["something-new", "The file couldn't be saved."],
])("the error %s is a sentence", async (error, message) => {
  const { saveFile } = await load();
  app.onMessage = (m) => m.t === "file.start" && app.say({ t: "done", id: m.id, ok: false, error });
  // answered at once, or on the next turn: both must work
  expect(await saveFile(new Blob(["x"]), "a.png")).toEqual({ ok: false, message });
});

test("bytes that cannot be read any more end the file", async () => {
  const { saveFile } = await load();
  saver();
  const blob = new Blob(["x"]);
  blob.slice = () => {
    throw new Error("gone");
  };
  expect((await saveFile(blob, "a.png")).ok).toBe(false);
  expect(app.of("file.cancel")).toHaveLength(1);
});

/** Android's quick way. `spoil(index)` may return an error, or throw as Java does. */
function quick(files, spoil = () => "") {
  const taken = [];
  window.AppFiles = {
    piece(id, index, data) {
      const error = spoil(index);
      if (error) {
        queueMicrotask(() => app.say({ t: "done", id, ok: false, error })); // the app has removed the file
        return error;
      }
      taken.push(index);
      files.get(id).push(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
      return "";
    },
  };
  return taken;
}

test("on Android a large file goes through window.AppFiles, and a small one as before", async () => {
  const { saveFile, PIECE_BYTES } = await load("android");
  const files = saver();
  const taken = quick(files);
  const bytes = Uint8Array.from({ length: PIECE_BYTES * 2 + 10 }, (_, i) => (i * 7) % 251);
  const progress = [];
  const result = await saveFile(new Blob([bytes], { type: "video/mp4" }), "a.mp4", { onProgress: (f) => progress.push(f) });
  expect(result).toEqual({ ok: true, message: "Saved to Videos\\Visualization Playground." });
  expect(taken).toEqual([0, 1, 2]);
  expect(Buffer.concat([...files.values()][0]).equals(Buffer.from(bytes))).toBe(true);
  expect(app.of("file.piece")).toEqual([]);
  expect(app.sent.filter((m) => m.t.startsWith("file.")).map((m) => m.t)).toEqual(["file.start", "file.end"]);
  expect(progress[0]).toBe(0);
  expect(progress.at(-1)).toBe(1);
  expect(progress).toEqual([...progress].sort((a, b) => a - b));

  expect((await saveFile(new Blob([bytes.subarray(0, PIECE_BYTES)]), "b.png")).ok).toBe(true);
  expect(taken).toHaveLength(3);
  expect(app.of("file.piece")).toHaveLength(1);
});

test("an error of the quick way ends the file", async () => {
  const { saveFile } = await load("android");
  const files = saver();
  const taken = quick(files, (index) => (index === 1 ? "no-space" : ""));
  const big = new Blob([new Uint8Array(3_000_000)]);
  expect(await saveFile(big, "a.mp4")).toEqual({ ok: false, message: "Not saved: there isn't enough free space on this device." });
  await new Promise((r) => setTimeout(r, 20));
  expect(taken).toEqual([0]);
  expect(app.of("file.end")).toEqual([]);

  quick(files, () => {
    throw new Error("Java exception was raised during method invocation");
  });
  expect((await saveFile(big, "b.mp4")).ok).toBe(false);
  expect(app.of("file.cancel").at(-1).id).toBe(app.of("file.start").at(-1).id);
});

test("cancelling ends the quick way, too", async () => {
  const { saveFile } = await load("android");
  const stop = new AbortController();
  const taken = quick(saver(), (index) => void (index === 1 && stop.abort()));
  expect(await saveFile(new Blob([new Uint8Array(5_000_000)]), "a.mp4", { signal: stop.signal })).toEqual({ ok: false, message: "Not saved: it was cancelled." });
  await new Promise((r) => setTimeout(r, 20));
  expect(taken).toEqual([0, 1]);
  expect(app.of("file.end")).toEqual([]);
});

test("links lead to the website", async () => {
  const { shareOrigin, IN_APP } = await load();
  expect(shareOrigin()).toBe("https://visualization-playground.space");
  expect(IN_APP).toBe(true);
});

test("the clipboard, the picker and the screen", async () => {
  const { copyText, pickSettingsFile, keepAwake } = await load();
  const answer = (reply) => (app.onMessage = (m) => m.id && app.say({ t: "done", id: m.id, ...reply }));
  answer({ ok: true });
  await copyText("https://x");
  expect(app.of("copy")[0].text).toBe("https://x");
  answer({ ok: false, error: "write-failed" });
  await expect(copyText("x")).rejects.toThrow();

  answer({ ok: true, name: "a.json", text: "{}" });
  expect(await pickSettingsFile()).toEqual({ name: "a.json", text: "{}" });
  answer({ ok: false, error: "cancelled" });
  expect(await pickSettingsFile()).toBeNull();
  answer({ ok: false, error: "too-large" });
  await expect(pickSettingsFile()).rejects.toThrow("That file is larger than 2 MB.");
  answer({ ok: false, error: "write-failed" });
  await expect(pickSettingsFile()).rejects.toThrow("That file couldn't be read.");

  for (const on of [false, true, true, false, false]) expect(keepAwake(on)).toBeUndefined();
  expect(app.of("awake")).toEqual([{ t: "awake", on: true }, { t: "awake", on: false }]);
});

test.each([
  ["windows", "Windows doesn't let this app use the microphone. Allow it in Settings, Privacy & security, Microphone: turn on access for desktop apps."],
  ["android", "The app may not use the microphone. Allow it in Android's settings, under Apps, Visualization Playground, Permissions."],
  ["mac", "The app may not use the microphone. Allow it in System Settings, Privacy & Security, Microphone."],
  ["ios", "The app may not use the microphone. Allow it in Settings, under Visualization Playground.", "Another app is using the microphone. Close it, then try again."],
])("the microphone's texts on %s", async (platform, denied, busy = "Another program is using the microphone. Close it, then try again.") => {
  await load(platform);
  const { AUDIO_MESSAGES } = await import("../../app/wording.js");
  expect(AUDIO_MESSAGES["mic-denied"]).toEqual({ text: denied, retry: true });
  expect(AUDIO_MESSAGES["mic-missing"].text).toBe("No microphone was found.");
  expect(AUDIO_MESSAGES.busy.text).toBe(busy);
  expect(AUDIO_MESSAGES.lost.text).toBe("The microphone stopped working.");
  expect(AUDIO_MESSAGES.unreachable.text).toBe("The sound analysis could not start.");
  for (const code of ["mic-denied", "mic-missing", "busy", "lost", "unreachable"]) expect(AUDIO_MESSAGES[code].retry).toBe(true);
});
