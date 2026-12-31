// specs/008-csharp-maui/contracts/app-bridge.md § Transport (T057).
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { examples, installApp, removeApp, startPage } from "./fakeApp.js";

let app;
beforeEach(() => (app = installApp()));
afterEach(() => {
  removeApp();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("the page says ready, and hello names the system and the version", async () => {
  const { bridge, started } = await startPage(app, { platform: "android" });
  await started;
  expect(app.sent).toEqual([{ t: "ready" }]);
  expect(bridge.platform()).toBe("android");
  expect(bridge.version()).toBe("1.2.3");
  await bridge.startBridge();
  expect(app.sent).toHaveLength(1); // once is enough
});

test("without hello the page starts after 2 seconds and guesses the system", async () => {
  vi.useFakeTimers();
  const { bridge, started } = await startPage(app, { hello: false });
  let ready = false;
  started.then(() => (ready = true));
  await vi.advanceTimersByTimeAsync(1999);
  expect(ready).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(ready).toBe(true);
  expect(bridge.platform()).toBe("windows");
  expect(bridge.version()).toBeNull();
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Linux; Android 16; wv)");
  expect(bridge.platform()).toBe("android");
});

test.each([
  ["ios", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148", 5],
  ["ios", "Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148", 5],
  ["ios", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)", 5], // an iPad calls itself a Mac
  ["mac", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)", 0],
  ["windows", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36 Edg/144.0.0.0", 10],
])("without hello, %s is guessed from the web view's name", async (system, name, touches) => {
  const { bridge } = await startPage(app, { hello: false });
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(name);
  vi.stubGlobal("navigator", new Proxy(navigator, { get: (n, key) => (key === "maxTouchPoints" ? touches : Reflect.get(n, key, n)) }));
  expect(bridge.platform()).toBe(system);
  app.say({ t: "hello", platform: "android", version: "1.0.0" }); // the app knows better
  expect(bridge.platform()).toBe("android");
});

test("ids count up, and each request gets its own answer, once", async () => {
  const { bridge } = await startPage(app);
  const a = bridge.request("copy", { text: "a" });
  const b = bridge.request("pick");
  expect(app.sent.slice(1)).toEqual([{ t: "copy", id: a.id, text: "a" }, { t: "pick", id: b.id }]);
  expect(b.id).toBe(a.id + 1);
  app.say({ t: "done", id: b.id, ok: true, name: "x" });
  app.say({ t: "done", id: a.id, ok: false, error: "write-failed" });
  app.say({ t: "done", id: a.id, ok: true }); // a second answer changes nothing
  expect(await a.done).toEqual({ t: "done", id: a.id, ok: false, error: "write-failed" });
  expect((await b.done).name).toBe("x");
});

test("every example of the app arrives as it is", async () => {
  const { bridge } = await startPage(app);
  for (const message of examples.fromApp) {
    const got = vi.fn();
    const off = bridge.on(message.t, got);
    app.say(message);
    off();
    app.say(message);
    expect(got.mock.calls).toEqual([[message]]);
  }
});

test("unknown messages and broken ones are ignored, and a listener's mistake stays its own", async () => {
  const { bridge } = await startPage(app);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const got = vi.fn();
  bridge.on("screen", () => {
    throw new Error("mine");
  });
  bridge.on("screen", got);
  for (const text of ["", "{", "null", "5", '"x"', '{"t":"something-new"}', '{"t":"done","id":99,"ok":true}']) app.sayText(text);
  app.say({ t: "screen", full: true, later: "a new field" });
  expect(got).toHaveBeenCalledTimes(1);
  expect(log).toHaveBeenCalledTimes(1);
});

test("without an app every request ends", async () => {
  removeApp();
  const { bridge } = await startPage(app, { hello: false });
  expect(bridge.send({ t: "ready" })).toBe(false);
  expect(await bridge.request("pick").done).toMatchObject({ ok: false, error: "no-app" });
});
