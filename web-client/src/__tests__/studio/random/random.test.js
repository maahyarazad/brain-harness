// Random (specs/007-kaleidoscope-random Story 3) with fake visualizations and a fake clock.
import { afterEach, describe, expect, test, vi } from "vitest";
import { createRandomInstance, MIN_STAY_MS, MAX_STAY_MS, FADE_MS } from "../../../studio/visualizations/random/instance.js";
import { VISUALS } from "../../../studio/visualizations/random/visuals.js";
import random from "../../../studio/visualizations/random/index.js";
import { CATALOG } from "../../../studio/catalog.js";
import { createRng } from "../../../studio/core/rng.js";
import { defaultsOf } from "../../../studio/core/knobs.js";
import { installCanvasStub } from "../canvasStub.js";

installCanvasStub();
afterEach(() => vi.restoreAllMocks());

function fakeVisual(name, { fails = () => false } = {}) {
  const made = [];
  return {
    id: name,
    name,
    animated: true,
    random: false,
    knobs: [{ key: "size", label: "Size", type: "range", min: 0, max: 10, step: 1, default: 7 }],
    presets: [{ id: "other", name: "Other", values: { size: 1 } }],
    made,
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

function setup({ visuals = ["a", "b", "c"].map((n) => fakeVisual(n)), seed = 1, frameMs = 1000 } = {}) {
  let t = 0;
  let due = [];
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 240;
  const controller = {
    takeFrames: vi.fn(() => ({ frames: due.splice(0), demo: false })),
    endFrame: vi.fn(), report: vi.fn(), reset: vi.fn(), action: vi.fn(), setPlaying: vi.fn(), destroy: vi.fn(), onSourceChange: vi.fn(() => vi.fn()),
  };
  const ctx = { dpr: 1, gpuForced: "auto", reportStats: vi.fn(), reportNotice: vi.fn(), requestPlay: vi.fn(), requestRestart: vi.fn() };
  const inst = createRandomInstance({ canvas, config: { values: {}, seed: 0 }, ctx, controller, visuals, rng: createRng(seed), now: () => t });
  const frame = (ms = frameMs) => {
    t += ms;
    inst.step();
    inst.render();
  };
  const alive = () => visuals.flatMap((v) => v.made).filter((i) => !i.unsupported && !i.destroy.mock.calls.length);
  return { inst, visuals, controller, ctx, frame, alive, dbg: () => inst.__debug, push: (...f) => due.push(...f), skip: (ms) => (t += ms) };
}

describe("changing", () => {
  test("each stays 3 to 5 minutes, all of them come up, and never the same twice in a row", () => {
    const s = setup();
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

  test("time spent paused or in a hidden tab does not count", () => {
    const s = setup();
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

  test("two run side by side only while one fades into the other", () => {
    const s = setup({ frameMs: 16 });
    s.frame(0);
    s.frame(16);
    while (!s.dbg().leaving) s.frame(16);
    expect(s.alive()).toHaveLength(2);
    for (let ms = 0; ms <= FADE_MS + 16; ms += 16) s.frame(16);
    expect(s.dbg().leaving).toBeNull();
    expect(s.alive()).toHaveLength(1);
  });

  test("a slow device changes without the fade", () => {
    const s = setup({ frameMs: 100 });
    const first = s.dbg().current;
    s.frame(0);
    while (s.dbg().current === first) s.frame(100);
    expect(s.dbg().leaving).toBeNull();
    expect(s.alive()).toHaveLength(1);
  });
});

test("every visualization gets its own defaults, whatever the config says", () => {
  const s = setup();
  s.inst.update({ values: { size: 2 }, seed: 9 }, ["size"]);
  for (let sec = 0; sec < 3600; sec++) s.frame(1000);
  for (const v of s.visuals) {
    expect(v.made.length).toBeGreaterThan(0);
    for (const i of v.made) expect(i.config).toEqual(defaultsOf(v));
  }
});

test("Random offers no settings and no presets", () => {
  expect(random.presets).toEqual([]);
  expect(random.knobs.filter((k) => !k.hidden)).toEqual([]);
  expect(random.random).toBe(false);
});

test("the microphone outlives every change, and both visualizations of a fade hear the same frames", () => {
  const s = setup({ frameMs: 16 });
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
  test("one that cannot run here is never shown", () => {
    const visuals = [fakeVisual("a"), fakeVisual("bad", { fails: () => true }), fakeVisual("c")];
    const s = setup({ visuals });
    const names = new Set();
    for (let sec = 0; sec < 3600; sec++) {
      s.frame(1000);
      names.add(s.dbg().current.module.name);
    }
    expect(names).toEqual(new Set(["a", "c"]));
  });

  test("with only one that runs, it stays", () => {
    const visuals = [fakeVisual("a"), fakeVisual("bad", { fails: () => true })];
    const s = setup({ visuals });
    for (let sec = 0; sec < 1000; sec++) s.frame(1000);
    expect(s.dbg().current.module.name).toBe("a");
    expect(visuals[0].made).toHaveLength(1);
  });

  test("with none, there is no instance", () => {
    expect(setup({ visuals: [fakeVisual("bad", { fails: () => true })] }).inst).toBeNull();
  });

  test("one that loses its graphics context is started again, and its time goes on", () => {
    const s = setup();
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

test("keys act on the shared microphone; pointers reach the one showing", () => {
  const s = setup();
  expect(s.inst.pointer({ type: "key", key: "m" })).toBe(true);
  expect(s.controller.action).toHaveBeenCalledWith("mic");
  s.inst.pointer({ type: "down", x: 5, y: 6, pointerId: 1 });
  expect(s.dbg().current.inst.pointer).toHaveBeenCalledWith({ type: "down", x: 5, y: 6, pointerId: 1 });
});

test("the list holds every Sync Audio Visual visualization except Random itself, the kaleidoscope as its own version for Random", () => {
  const section = CATALOG.filter((e) => e.category === "sync-audio-visual").map((e) => e.id);
  expect(section).toContain("kaleidoscope-custom");
  // Not in Random yet: specs/010-studio-library-wiki, Story 4.
  const later = CATALOG.filter((e) => e.original).map((e) => e.id);
  const expected = section.filter((id) => id !== "audio-random" && !later.includes(id)).map((id) => (id === "kaleidoscope-custom" ? "kaleidoscope" : id));
  expect(VISUALS.map((v) => v.id)).toEqual(expected);
});
