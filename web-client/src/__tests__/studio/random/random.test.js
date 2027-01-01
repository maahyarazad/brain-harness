// Random (specs/007-kaleidoscope-random Story 3, specs/010-studio-library-wiki/contracts/studio-stage.md §5) with fake
// visualizations and a fake clock.
import { afterEach, describe, expect, test, vi } from "vitest";
import { createRandomInstance, FADE_MS, LOAD_AFTER_MS, LONGER_MS, MAX_STAY_MS, MIN_STAY_MS, RETRY_MS, SILENT_MS } from "../../../studio/visualizations/random/instance.js";
import { createLoader } from "../../../studio/visualizations/random/loader.js";
import { ON_THE_PICTURE, VISUALS } from "../../../studio/visualizations/random/visuals.js";
import random from "../../../studio/visualizations/random/index.js";
import { STUDIO } from "../../../studio/catalog.js";
import { createRng } from "../../../studio/core/rng.js";
import { defaultsOf } from "../../../studio/core/knobs.js";
import { installCanvasStub } from "../canvasStub.js";

installCanvasStub();
afterEach(() => vi.restoreAllMocks());

function fakeVisual(name, { fails = () => false, ...more } = {}) {
  const made = [];
  return {
    id: name,
    name,
    animated: true,
    random: false,
    knobs: [{ key: "size", label: "Size", type: "range", min: 0, max: 10, step: 1, default: 7 }],
    presets: [{ id: "other", name: "Other", values: { size: 1 } }],
    made,
    ...more,
    create(canvas, config, ctx) {
      const frames = [];
      const inst = {
        canvas, config, ctx, frames,
        unsupported: fails(made.length),
        step: vi.fn(() => frames.push(...ctx.audio.takeFrames().frames)),
        render: vi.fn(() => { ctx.audio.report({ levels: { bass: name } }); ctx.audio.endFrame(); }),
        reset: vi.fn(),
        resize: vi.fn(),
        pointer: vi.fn(() => true),
        destroy: vi.fn(() => ctx.audio.destroy()),
      };
      made.push(inst);
      return inst;
    },
  };
}

/** `loaded`: how many are loaded before it starts; `items`: what differs from `{ id, load }`, by name. */
async function setup({ visuals = ["a", "b", "c"].map((n) => fakeVisual(n)), loaded = visuals.length, items = {}, listening = false, config = { values: {}, seed: 0 }, onPicture, seed = 1, frameMs = 1000 } = {}) {
  let t = 0;
  let due = [];
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 240;
  const loader = createLoader(visuals.map((v) => ({ id: v.id, load: vi.fn(async () => ({ default: v })), ...items[v.id] })));
  for (const item of loader.items.slice(0, loaded)) await loader.load(item);
  for (const item of loader.items) item.load.mockClear();
  const controller = {
    active: listening,
    takeFrames: vi.fn(() => ({ frames: due.splice(0), demo: false })),
    endFrame: vi.fn(), report: vi.fn(), reset: vi.fn(), action: vi.fn(), setPlaying: vi.fn(), destroy: vi.fn(), onSourceChange: vi.fn(() => vi.fn()),
  };
  const ctx = { dpr: 1, gpuForced: "auto", reportStats: vi.fn(), reportNotice: vi.fn(), requestPlay: vi.fn(), requestRestart: vi.fn() };
  const inst = createRandomInstance({ canvas, config, ctx, controller, loader, onPicture, rng: createRng(seed), now: () => t });
  const frame = (ms = frameMs) => {
    t += ms;
    inst.step();
    inst.render();
  };
  const alive = () => visuals.flatMap((v) => v.made).filter((i) => !i.unsupported && !i.destroy.mock.calls.length);
  return { inst, visuals, loader, canvas, controller, ctx, frame, alive, dbg: () => inst.__debug, push: (...f) => due.push(...f), skip: (ms) => (t += ms) };
}

describe("changing", () => {
  test("each stays 3 to 5 minutes, all of them come up, and never the same twice in a row", async () => {
    const s = await setup();
    s.frame(0);
    const seen = [];
    const stays = [];
    let name = s.dbg().current.module.name;
    let since = 0;
    for (let sec = 1; sec < 6 * 3600; sec++) {
      s.frame(1000);
      const now = s.dbg().current.module.name;
      if (now !== name) {
        stays.push((sec - since) * 1000);
        seen.push(name);
        name = now;
        since = sec;
      }
    }
    expect(stays.length).toBeGreaterThan(70);
    for (const ms of stays) {
      expect(ms).toBeGreaterThanOrEqual(MIN_STAY_MS);
      expect(ms).toBeLessThanOrEqual(MAX_STAY_MS + 1000);
    }
    expect(Math.max(...stays) - Math.min(...stays)).toBeGreaterThan(60000); // not a fixed length
    expect(new Set(seen)).toEqual(new Set(["a", "b", "c"]));
    seen.forEach((n, i) => i && expect(n).not.toBe(seen[i - 1]));
    expect(s.alive().length).toBeLessThanOrEqual(2);
  });

  test("time spent paused or in a hidden tab does not count", async () => {
    const s = await setup();
    s.frame(0);
    s.frame(500);
    s.inst.setPlaying(false);
    s.skip(20 * 60 * 1000);
    s.inst.setPlaying(true);
    s.frame(16);
    expect(s.dbg().played).toBe(500);
    s.frame(20 * 60 * 1000); // a hidden tab: one long gap
    expect(s.dbg().played).toBe(1500);
  });

  test("two run side by side only while one fades into the other", async () => {
    const s = await setup({ frameMs: 16 });
    s.frame(0);
    s.frame(16);
    while (!s.dbg().leaving) s.frame(16);
    expect(s.alive()).toHaveLength(2);
    for (let ms = 0; ms <= FADE_MS + 16; ms += 16) s.frame(16);
    expect(s.dbg().leaving).toBeNull();
    expect(s.alive()).toHaveLength(1);
  });

  test("a slow device changes without the fade", async () => {
    const s = await setup({ frameMs: 100 });
    const first = s.dbg().current;
    s.frame(0);
    while (s.dbg().current === first) s.frame(100);
    expect(s.dbg().leaving).toBeNull();
    expect(s.alive()).toHaveLength(1);
  });
});

test("every visualization gets its own defaults, whatever the config says", async () => {
  const s = await setup();
  s.inst.update({ values: { size: 2 }, seed: 9 }, ["size"]);
  for (let sec = 0; sec < 3600; sec++) s.frame(1000);
  for (const v of s.visuals) {
    expect(v.made.length).toBeGreaterThan(0);
    for (const i of v.made) expect(i.config).toEqual(defaultsOf(v));
  }
});

test("Random offers no settings and no presets", async () => {
  expect(random.presets).toEqual([]);
  expect(random.knobs.filter((k) => !k.hidden)).toEqual([]);
  expect(random.random).toBe(false);
});

test("the microphone outlives every change, and both visualizations of a fade hear the same frames", async () => {
  const s = await setup({ frameMs: 16 });
  s.frame(0);
  while (!s.dbg().leaving) s.frame(16);
  const { leaving, current } = s.dbg();
  s.push({ timestamp: 1 });
  s.frame(16);
  expect(leaving.inst.frames).toEqual([{ timestamp: 1 }]);
  expect(current.inst.frames).toEqual([{ timestamp: 1 }]);
  for (let i = 0; i < 200; i++) s.frame(16);
  expect(leaving.inst.destroy).toHaveBeenCalled();
  expect(s.controller.destroy).not.toHaveBeenCalled();
  expect(s.controller.report.mock.lastCall[0].levels.bass).toBe(current.module.name);
  s.inst.destroy();
  s.inst.destroy();
  expect(s.controller.destroy).toHaveBeenCalledTimes(1);
  expect(s.alive()).toHaveLength(0);
});

describe("trouble", () => {
  test("one that cannot run here is never shown", async () => {
    const visuals = [fakeVisual("a"), fakeVisual("bad", { fails: () => true }), fakeVisual("c")];
    const s = await setup({ visuals });
    const names = new Set();
    for (let sec = 0; sec < 3600; sec++) {
      s.frame(1000);
      names.add(s.dbg().current.module.name);
    }
    expect(names).toEqual(new Set(["a", "c"]));
  });

  test("with only one that runs, it stays", async () => {
    const visuals = [fakeVisual("a"), fakeVisual("bad", { fails: () => true })];
    const s = await setup({ visuals });
    for (let sec = 0; sec < 1000; sec++) s.frame(1000);
    expect(s.dbg().current.module.name).toBe("a");
    expect(visuals[0].made).toHaveLength(1);
  });

  test("with none, there is no instance", async () => {
    expect((await setup({ visuals: [fakeVisual("bad", { fails: () => true })] })).inst).toBeNull();
  });

  test("one that loses its graphics context is started again, and its time goes on", async () => {
    const s = await setup();
    for (let i = 0; i < 10; i++) s.frame(1000);
    const { module, inst } = s.dbg().current;
    const { stay } = s.dbg();
    inst.ctx.requestRestart({ forceProcessor: true });
    s.frame(1000);
    expect(inst.destroy).toHaveBeenCalledTimes(1);
    expect(s.dbg().current.module).toBe(module);
    expect(s.dbg().current.inst).not.toBe(inst);
    expect(s.dbg().stay).toBe(stay);
    expect(s.dbg().played).toBeGreaterThan(9000);
  });
});

test("keys act on the shared microphone; pointers reach the one showing", async () => {
  const s = await setup();
  expect(s.inst.pointer({ type: "key", key: "m" })).toBe(true);
  expect(s.controller.action).toHaveBeenCalledWith("mic");
  s.inst.pointer({ type: "down", x: 5, y: 6, pointerId: 1 });
  expect(s.dbg().current.inst.pointer).toHaveBeenCalledWith({ type: "down", x: 5, y: 6, pointerId: 1 });
});

test("a pointer fits the smaller canvas of a slow device", async () => {
  const visuals = [fakeVisual("slow", { quality: { scale: { low: 0.5 } } })];
  const s = await setup({ visuals });
  const { inst, canvas } = s.dbg().current;
  expect([canvas.width, canvas.height]).toEqual([320, 240]);
  for (let ms = 0; ms < 3000; ms += 100) s.frame(100); // ten pictures a second
  expect([canvas.width, canvas.height]).toEqual([160, 160]);
  expect(inst.resize).toHaveBeenCalledWith(160, 160);
  expect(inst.ctx.dpr).toBe(0.5);
  s.inst.pointer({ type: "down", x: 320, y: 120, pointerId: 1 });
  expect(inst.pointer).toHaveBeenLastCalledWith({ type: "down", x: 160, y: 80, pointerId: 1 });
  s.canvas.width = 800;
  s.canvas.height = 600;
  s.inst.resize(800, 600);
  expect(inst.resize).toHaveBeenLastCalledWith(400, 300);
  for (let ms = 0; ms < 40000; ms += 16) s.frame(16);
  expect([canvas.width, canvas.height]).toEqual([800, 600]);
  expect(inst.destroy).not.toHaveBeenCalled();
});

test("the catalog's picture shows the chosen ones side by side, and waits until each is finished", async () => {
  const visuals = ["a", "b", "c"].map((n) => fakeVisual(n));
  const s = await setup({ visuals, config: { values: { demo: true }, seed: 0 }, onPicture: ["c", "a"] });
  expect(visuals.map((v) => v.made.length)).toEqual([1, 0, 1]);
  const julia = visuals[2].made[0];
  julia.isBusy = () => true;
  s.inst.render();
  expect(s.inst.isBusy()).toBe(true);
  julia.isBusy = () => false;
  const draw = vi.spyOn(s.canvas.getContext("2d"), "drawImage");
  expect(s.inst.isBusy()).toBe(false);
  expect(draw.mock.calls.map(([canvas]) => canvas)).toEqual([julia.canvas, visuals[0].made[0].canvas]);
  s.inst.destroy();
  expect(s.alive()).toHaveLength(0);
});

test("one that looks after its own speed keeps its canvas", async () => {
  const s = await setup({ visuals: [fakeVisual("k")], items: { k: { paced: true } } });
  for (let ms = 0; ms < 3000; ms += 100) s.frame(100);
  expect(s.dbg().current.canvas.width).toBe(320);
});

describe("loading", () => {
  const settle = () => new Promise((r) => setTimeout(r, 0));
  const asked = (s) => s.loader.items.filter((i) => i.load.mock.calls.length).map((i) => i.id);

  test("the next one is loaded while the first one plays, and follows it", async () => {
    const s = await setup({ loaded: 1 });
    expect(s.dbg().current.module.name).toBe("a");
    s.frame(0);
    for (let ms = 0; ms < LOAD_AFTER_MS - 1000; ms += 1000) s.frame(1000);
    expect(asked(s)).toEqual([]);
    s.frame(1000);
    s.frame(1000);
    const { id } = s.dbg().next;
    expect(asked(s)).toEqual([id]);
    await settle();
    while (s.dbg().current.module.name === "a") s.frame(1000);
    expect(s.dbg().current.module.name).toBe(id);
    expect(asked(s)).toEqual([id]);
  });

  test("if it is not ready in time, another loaded one comes", async () => {
    const s = await setup({ loaded: 2 });
    for (const item of s.loader.items) item.load.mockImplementation(() => new Promise(() => {}));
    const first = s.dbg().current.module.name;
    while (s.dbg().current.module.name === first) s.frame(1000);
    expect(["a", "b"]).toContain(s.dbg().current.module.name);
  });

  test("with none ready, the same one stays another minute, and the next one comes when it is there", async () => {
    const s = await setup({ loaded: 1 });
    let arrive;
    for (const item of s.loader.items) item.load.mockImplementation(() => new Promise((r) => (arrive = () => r({ default: s.visuals.find((v) => v.id === item.id) }))));
    s.frame(0);
    const { stay } = s.dbg();
    while (s.dbg().stay === stay) s.frame(1000);
    expect(s.dbg().current.module.name).toBe("a");
    expect(s.dbg().stay - s.dbg().played).toBe(LONGER_MS);
    expect(s.visuals[0].made).toHaveLength(1);
    arrive();
    await settle();
    for (let ms = 0; ms <= LONGER_MS; ms += 1000) s.frame(1000);
    expect(s.dbg().current.module.name).not.toBe("a");
  });

  test("without network it goes on with what it has, and tries again now and then", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const s = await setup({ loaded: 1 });
    for (const item of s.loader.items) item.load.mockRejectedValue(new Error("offline"));
    for (let sec = 0; sec < 600; sec++) {
      s.frame(1000);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    }
    expect(s.dbg().current.module.name).toBe("a");
    expect(warn.mock.calls.length).toBeGreaterThan(10);
    expect(warn.mock.calls.length).toBeLessThanOrEqual(600000 / RETRY_MS);
  });

  test("when the first one cannot run here, another is loaded and shown", async () => {
    const visuals = [fakeVisual("bad", { fails: () => true }), fakeVisual("b")];
    const s = await setup({ visuals, loaded: 1 });
    expect(s.inst).not.toBeNull();
    expect(s.dbg().current).toBeNull();
    s.frame(16);
    s.inst.pointer({ type: "down", x: 1, y: 1, pointerId: 1 });
    s.inst.resize(320, 240);
    s.inst.reset();
    await settle();
    s.frame(16);
    expect(s.dbg().current.module.name).toBe("b");
  });

  test("when none of them can, it asks once for the message in place of the picture", async () => {
    const visuals = ["x", "y"].map((n) => fakeVisual(n, { fails: () => true }));
    const s = await setup({ visuals, loaded: 1 });
    await settle();
    for (let i = 0; i < 5; i++) s.frame(16);
    expect(s.ctx.requestRestart).toHaveBeenCalledTimes(1);
    expect(s.ctx.requestRestart).toHaveBeenCalledWith({ forceProcessor: true });
  });
});

describe("one that needs sound", () => {
  const items = { a: { needsSound: true } };
  const hour = (s) => {
    const names = new Set();
    for (let sec = 0; sec < 3600; sec++) {
      s.frame(1000);
      names.add(s.dbg().current.module.name);
    }
    return names;
  };

  test("comes only while something listens", async () => {
    expect(hour(await setup({ items }))).toEqual(new Set(["b", "c"]));
    expect(hour(await setup({ items, listening: true }))).toEqual(new Set(["a", "b", "c"]));
  });

  test("goes ten seconds after the microphone was stopped", async () => {
    const s = await setup({ items, listening: true });
    while (s.dbg().current.module.name !== "a") s.frame(1000);
    s.controller.active = false;
    for (let ms = 0; ms < SILENT_MS - 1000; ms += 1000) s.frame(1000);
    expect(s.dbg().current.module.name).toBe("a");
    s.frame(1000);
    expect(s.dbg().current.module.name).not.toBe("a");
  });

  test("stays when the microphone is back within that time", async () => {
    const s = await setup({ items, listening: true });
    while (s.dbg().current.module.name !== "a") s.frame(1000);
    for (const on of [false, true, false]) {
      s.controller.active = on;
      for (let ms = 0; ms < SILENT_MS / 2; ms += 1000) s.frame(1000);
    }
    expect(s.dbg().current.module.name).toBe("a");
  });
});

describe("what is loaded before it starts", () => {
  const items = (...ids) => ids.map((id) => ({ id, needsSound: id === "fluid", notFirst: id === "slow", load: vi.fn(async () => ({ default: { id, knobs: [], presets: [] } })) }));

  test("one, never one that starts slowly, and none that needs sound unless something listens", async () => {
    const first = async (seed, listening) => {
      const loader = createLoader(items("fluid", "slow", "b", "c"));
      await loader.prepare({ listening, rng: createRng(seed) });
      expect(loader.items.filter((i) => i.load.mock.calls.length)).toEqual([loader.first]);
      expect(loader.get(loader.first).id).toBe(loader.first.id);
      return loader.first.id;
    };
    const seen = { true: new Set(), false: new Set() };
    for (let seed = 1; seed < 40; seed++) for (const listening of [true, false]) seen[listening].add(await first(seed, listening));
    expect(seen.false).toEqual(new Set(["b", "c"]));
    expect(seen.true).toEqual(new Set(["fluid", "b", "c"]));
  });

  test("another, if one cannot be loaded; and an error, if none can", async () => {
    const loader = createLoader(items("a", "b", "c"));
    loader.items[0].load.mockRejectedValue(new Error("gone"));
    loader.items[1].load.mockRejectedValue(new Error("gone"));
    await loader.prepare({ rng: createRng(1) });
    expect(loader.first.id).toBe("c");
    loader.items[2].load.mockRejectedValue(new Error("gone"));
    await expect(loader.prepare({ rng: createRng(1) })).rejects.toThrow("gone");
  });

  test("it is not ready before it has prepared itself", async () => {
    let done;
    const prepare = vi.fn(() => new Promise((r) => (done = r)));
    const loader = createLoader([{ id: "k", load: async () => ({ default: { id: "k", knobs: [], presets: [], prepare } }) }]);
    const loading = loader.load(loader.items[0]);
    await new Promise((r) => setTimeout(r, 0));
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(loader.get(loader.items[0])).toBeNull();
    done();
    await loading;
    expect(loader.get(loader.items[0]).id).toBe("k");
  });

  test("for the catalog's picture, those that are on it", async () => {
    const loader = createLoader(items("a", "b", "c"));
    await loader.prepare({ ids: ["a", "c"], rng: createRng(1) });
    expect(["a", "b", "c"].map((_, i) => Boolean(loader.get(loader.items[i])))).toEqual([true, false, true]);
  });
});

test("Random chooses from all of the Studio except itself; the kaleidoscope is its own version, and only the fluid needs sound", async () => {
  const expected = STUDIO.filter((e) => e.id !== "audio-random").map((e) => (e.id === "kaleidoscope-custom" ? "kaleidoscope" : e.id));
  expect(VISUALS.map((v) => v.id).sort()).toEqual(expected.sort());
  expect(VISUALS).toHaveLength(10);
  expect(VISUALS.filter((v) => v.needsSound).map((v) => v.id)).toEqual(["audio-fluid"]);
  expect(VISUALS.filter((v) => v.notFirst).map((v) => v.id)).toEqual(["kaleidoscope"]);
  for (const id of ON_THE_PICTURE) expect(VISUALS.map((v) => v.id)).toContain(id);
  for (const v of VISUALS) expect((await v.load()).default.id).toBe(v.id);
});

test("it uses the Studio's microphone when it is given one", async () => {
  await random.prepare(defaultsOf(random));
  const audio = { takeFrames: () => ({ frames: [], demo: false }), endFrame() {}, report() {}, reset() {}, action: vi.fn(), setPlaying() {}, onSourceChange: () => () => {}, destroy: vi.fn(), active: false };
  const canvas = document.createElement("canvas");
  const ctx = { dpr: 1, gpuForced: "processor", audio, reportStats() {}, reportNotice() {}, reportDetails() {}, requestPlay() {}, requestRestart() {}, showMessage() {}, clearMessage() {} };
  const inst = random.create(canvas, defaultsOf(random), ctx);
  inst.action("mic");
  expect(audio.action).toHaveBeenCalledWith("mic");
  expect(inst.__debug.controller).toBe(audio);
  inst.destroy();
  expect(audio.destroy).toHaveBeenCalled();
});
