// The adapter that makes a sound version of a visualization (specs/010-studio-library-wiki/contracts/sound-version.md §1),
// with an original that writes down its calls.
import { afterEach, describe, expect, test, vi } from "vitest";
import { createSoundVersion } from "../../../studio/visualizations/soundVersion/create.js";
import { demoFrame } from "../../../studio/audio/demo.js";
import { createSoundDrive } from "../../../studio/audio/soundDrive.js";
import { defaultsOf, validateConfig } from "../../../studio/core/knobs.js";
import { createModuleContext } from "../../../studio/core/moduleContext.js";

afterEach(() => vi.restoreAllMocks());

const LOUD = { timestamp: 0, bass: 0.9, mid: 0.9, treble: 0.9, power: 0.9, centroid: 1000, onset: false, soundActive: true };

/** An original with three settings, of which the sound version keeps two. */
function original({ unsupported = false, still = false, free = null } = {}) {
  const log = [];
  const made = [];
  return {
    log,
    made,
    id: "original",
    name: "Original",
    animated: true,
    random: true,
    interactive: true,
    stepsPerFrame: 3,
    defaultView: { yaw: 1 },
    validateView: (view) => ({ value: view, replaced: [] }),
    knobs: [
      { key: "size", label: "Size", type: "range", min: 0, max: 100, step: 1, default: 10 },
      { key: "turn", label: "Turn", type: "range", min: 0, max: 100, step: 1, default: 20 },
      { key: "color", label: "Color", type: "range", min: 0, max: 100, step: 1, default: 30 },
    ],
    presets: [],
    create(canvas, config, ctx) {
      const inst = {
        canvas, config, ctx, unsupported, busy: false, path: "gpu",
        ...(still ? {} : { step: () => log.push(["step"]), render: () => log.push(["render"]), reset: () => log.push(["reset"]) }),
        update: (c, keys, meta) => log.push(["update", c, keys, meta]),
        inject: (points) => log.push(["inject", points]),
        pointer: vi.fn((ev) => (log.push(["pointer", ev]), ev.type === "key" ? ev.key === "c" : undefined)),
        isBusy: () => inst.busy,
        ...(free ? { isFree: free } : {}),
        resize: (w, h) => log.push(["resize", w, h]),
        destroy: vi.fn(() => log.push(["destroy"])),
      };
      made.push(inst);
      return inst;
    },
  };
}

function setup({ base = original(), step = () => ({}), values = {}, shared = true, view, warmUp, ctx: extra = {} } = {}) {
  const heard = [];
  const drives = [];
  const module = createSoundVersion({
    id: "audio-original",
    base,
    keep: { size: { max: 50, default: 15 }, color: {} },
    fixed: { turn: 21 },
    moves: { bass: "it swells", mid: "it turns", treble: "it glows" },
    presets: [{ id: "big", name: "Big", values: { size: 50 } }],
    warmUp,
    createDrive: (options) => {
      const drive = { options, reset: vi.fn(), step: (s) => (heard.push(s), step(s, heard.length)) };
      drives.push(drive);
      return drive;
    },
  });
  let due = [];
  const controller = {
    takeFrames: vi.fn(() => ({ frames: due.splice(0), demo: false })),
    endFrame: vi.fn(), report: vi.fn(), reset: vi.fn(), action: vi.fn(), setPlaying: vi.fn(), setSoundGate: vi.fn(), destroy: vi.fn(),
    onSourceChange: vi.fn((fn) => ((controller.changed = fn), controller.stopListening)),
    stopListening: vi.fn(),
  };
  const told = { view: vi.fn(), input: vi.fn(), values: vi.fn(), open: vi.fn() };
  const handle = createModuleContext({ seed: 5, dpr: 2, onView: told.view, onInput: told.input, onValues: told.values, onOpen: told.open, ...extra });
  if (shared) handle.ctx.audio = controller;
  const config = { ...defaultsOf(module), seed: 5 };
  config.values = { ...config.values, ...values };
  if (view) config.view = view;
  const canvas = document.createElement("canvas");
  canvas.width = 400;
  canvas.height = 200;
  const inst = module.create(canvas, config, handle.ctx);
  const picture = (frames = []) => {
    due.push(...frames);
    inst.step();
    inst.render();
  };
  const count = (name) => base.log.filter(([n]) => n === name).length;
  return { module, base, controller, told, config, inst, heard, drives, picture, count, log: base.log, child: base.made[0], handle };
}

describe("the module", () => {
  test("keeps the chosen settings of the original, and adds those of the sound", () => {
    const { module } = setup();
    expect(module).toMatchObject({ id: "audio-original", name: "Original", animated: true, random: true, interactive: true, stepsPerFrame: 1, defaultView: { yaw: 1 } });
    expect(module.actions.map((a) => a.label)).toEqual(["Microphone", "Stop", "Download data"]);
    expect(module.knobs.filter((k) => !k.hidden).map((k) => [k.key, k.label, k.group, k.min, k.max, k.default])).toEqual([
      ["size", "Size", undefined, 0, 50, 15],
      ["color", "Color", undefined, 0, 100, 30],
      ["sensitivity", "Sensitivity", "Sound", 1, 3, 1],
      ["bass", "Low sounds: it swells", "Sound", 0, 3, 1],
      ["mid", "Middle sounds: it turns", "Sound", 0, 3, 1],
      ["treble", "Bright sounds: it glows", "Sound", 0, 3, 1],
    ]);
    expect(module.knobs.find((k) => k.key === "demo")).toMatchObject({ hidden: true, default: false });
    expect(module.presets.map((p) => p.name)).toEqual(["Big", "Loud"]);
    expect(validateConfig(module, { values: module.presets[1].values, seed: 1 }).replaced).toEqual([]);
  });

  test("the original starts with what was kept, what is fixed, and where the sound version begins", () => {
    const { child } = setup({ values: { size: 40 }, step: () => ({ values: { turn: 33 } }), view: { yaw: 4 } });
    expect(child.config.values).toEqual({ size: 40, turn: 33, color: 30 });
    expect(child.config.view).toEqual({ yaw: 4 });
    expect(child.config.seed).toBe(5);
    expect(setup().child.config.values.turn).toBe(21);
  });

  test("what the original cannot do, it says itself", () => {
    const base = original({ unsupported: true });
    const { inst, controller } = setup({ base });
    expect(inst).toBe(base.made[0]);
    expect(controller.report).not.toHaveBeenCalled();
  });
});

describe("a picture", () => {
  test("is one update when something changed, and one render when nothing did", () => {
    const s = setup({ step: (_, n) => ({ values: { turn: n < 4 ? n : 4 } }) });
    for (let i = 0; i < 6; i++) s.picture();
    expect(s.log.filter(([n]) => n !== "step").map(([n]) => n)).toEqual(["update", "update", "update", "render", "render", "render"]);
    const [, config, keys, meta] = s.log.find(([n]) => n === "update");
    expect(config.values).toEqual({ size: 15, turn: 2, color: 30 });
    expect(keys).toEqual(["turn"]);
    expect(meta).toEqual({ sweep: true });
  });

  test("the same picture drawn twice does not hear twice", () => {
    const s = setup();
    s.picture([LOUD]);
    const n = s.heard.length;
    s.inst.render();
    expect(s.heard).toHaveLength(n);
  });

  test("an original that says whether it is free is asked that, whatever it is still busy with", () => {
    let free = true;
    let angle = 0;
    const s = setup({ base: original({ free: () => free }), step: () => ({ values: { angle: ++angle } }) });
    s.child.busy = true;
    const updates = () => s.log.filter(([what]) => what === "update").length;
    s.picture();
    expect(updates()).toBe(1);
    free = false;
    s.picture();
    expect(updates()).toBe(1);
  });

  test("waits while the original is busy, and then shows the newest values", () => {
    const s = setup({ step: (_, n) => ({ values: { turn: n } }) });
    s.child.busy = true;
    for (let i = 0; i < 5; i++) s.picture();
    expect(s.count("update")).toBe(0);
    s.child.busy = false;
    s.picture();
    const updates = s.log.filter(([n]) => n === "update");
    expect(updates).toHaveLength(1);
    expect(updates[0][1].values.turn).toBe(s.heard.length);
  });

  test("a still original, which has no step(), render() or reset(), is left alone when nothing changed", () => {
    const s = setup({ base: original({ still: true }) });
    expect(() => s.picture()).not.toThrow();
    expect(() => s.inst.reset()).not.toThrow();
    expect(s.count("update")).toBe(0);
  });

  test.each([[0.25, 60, 15], [1, 60, 60], [3, 60, 180], [2.5, 60, 150], [50, 60, 360], [0, 60, 0]])("rate %d: %d pictures are %d steps of the original", (rate, pictures, steps) => {
    const s = setup({ step: () => ({ rate }) });
    for (let i = 0; i < pictures; i++) s.picture();
    expect(s.count("step")).toBe(steps);
  });

  test("new cells and events reach the original, the events in pixels", () => {
    const s = setup({ step: (_, n) => (n === 2 ? { inject: [{ x: 0.5, y: 0.5 }], events: [{ type: "move", x: 0.5, y: 0.25, shiftKey: true }] } : { inject: [] }) });
    for (let i = 0; i < 3; i++) s.picture();
    expect(s.log.filter(([n]) => n === "inject")).toEqual([["inject", [{ x: 0.5, y: 0.5 }]]]);
    expect(s.log.filter(([n]) => n === "pointer")).toEqual([["pointer", { type: "move", x: 200, y: 50, shiftKey: true }]]);
  });
});

describe("sound", () => {
  test("the drive gets the levels, the time in seconds and the visitor's settings", () => {
    const s = setup({ values: { bass: 0, treble: 2 } });
    for (let i = 0; i < 60; i++) s.picture([LOUD]);
    expect(s.heard[0]).toMatchObject({ bass: 0, mid: 0, treble: 0, beat: 0, time: 0 }); // where it begins
    const last = s.heard.at(-1);
    expect(last.time).toBeCloseTo(1, 6);
    expect(last.bass).toBe(0);
    expect(last.mid).toBeCloseTo(1, 2);
    expect(last.treble).toBeCloseTo(2, 2);
    expect(last.values).toMatchObject({ size: 15, treble: 2 });
    expect(typeof s.drives[0].options.rng()).toBe("number");
  });

  test("the shared controller is used when there is one, otherwise it makes its own", () => {
    expect(setup().inst.__debug.controller.takeFrames).toBeDefined();
    const own = setup({ shared: false });
    expect(own.inst.__debug.controller).not.toBe(own.controller);
    expect(own.inst.__debug.controller.active).toBe(false);
    own.inst.destroy();
  });

  test("the hidden setting demo plays the demonstration", () => {
    const s = setup({ shared: false, values: { demo: true } });
    for (let i = 0; i < 90; i++) s.picture();
    const expected = createSoundDrive();
    let out;
    for (let i = 0; i < 90; i++) out = expected.step([demoFrame(i, 5)]);
    expect(s.heard.at(-1)).toMatchObject(out);
    expect(s.heard.filter((h) => h.beat)).toHaveLength(2);
    s.inst.destroy();
  });

  test("a new source starts the levels afresh, and the panel gets them twice a second", () => {
    const s = setup();
    for (let i = 0; i < 60; i++) s.picture([LOUD]);
    expect(s.controller.report).toHaveBeenCalledTimes(2);
    expect(s.controller.report.mock.lastCall[0].levels.bass).toBeGreaterThan(0.9);
    expect(s.controller.endFrame).toHaveBeenCalledTimes(60);
    s.controller.changed();
    s.picture();
    expect(s.heard.at(-1)).toMatchObject({ bass: 0, mid: 0, treble: 0 });
  });

  test("Sensitivity sets the gate of the sound detector", () => {
    const s = setup();
    expect(s.controller.setSoundGate).toHaveBeenLastCalledWith(-45);
    s.inst.update({ ...s.config, values: { ...s.config.values, sensitivity: 3 } }, ["sensitivity"]);
    expect(s.controller.setSoundGate).toHaveBeenLastCalledWith(-55);
    expect(s.count("update")).toBe(0); // nothing to draw
  });
});

describe("the visitor", () => {
  test("a kept setting reaches the original at once, with what the sound moves", () => {
    const s = setup({ step: (_, n) => ({ values: { turn: n } }) });
    s.picture();
    s.inst.update({ ...s.config, values: { ...s.config.values, color: 77 } }, ["color"]);
    const [, config, keys] = s.log.findLast(([n]) => n === "update");
    expect(config.values).toEqual({ size: 15, turn: 2, color: 77 });
    expect(keys).toEqual(["color"]);
  });

  test("pointers go on to the original, and the drive knows where they are", () => {
    const s = setup();
    const at = () => (s.picture(), s.heard.at(-1).pointer);
    expect(at()).toEqual({ inside: false, held: false });
    s.inst.pointer({ type: "move", x: 1, y: 2 });
    expect(at()).toEqual({ inside: true, held: false });
    s.inst.pointer({ type: "down", x: 1, y: 2, button: 0 });
    expect(at()).toEqual({ inside: true, held: true });
    s.inst.pointer({ type: "up", x: 1, y: 2 });
    expect(at()).toEqual({ inside: true, held: false });
    s.inst.pointer({ type: "leave", x: 1, y: 2 });
    expect(at()).toEqual({ inside: false, held: false });
    expect(s.child.pointer).toHaveBeenCalledTimes(4);
  });

  test("the original gets a key first; M, S and D are the microphone's", () => {
    const s = setup();
    expect(s.inst.pointer({ type: "key", key: "c" })).toBe(true);
    expect(s.controller.action).not.toHaveBeenCalled();
    for (const key of ["M", "s", "d"]) expect(s.inst.pointer({ type: "key", key })).toBe(true);
    expect(s.controller.action.mock.calls).toEqual([["mic"], ["stop"], ["download"]]);
    expect(s.inst.pointer({ type: "key", key: "x" })).toBe(false);
    expect(s.heard.at(-1).pointer.inside).toBe(false);
  });

  test("a view the visitor turned is told and kept; the sound's own turning is not told", () => {
    const s = setup({ step: ({ view }) => ({ view: { yaw: view.yaw + 1 } }) });
    s.picture();
    expect(s.log.findLast(([n]) => n === "update")[1].view).toEqual({ yaw: 3 });
    expect(s.told.view).not.toHaveBeenCalled();
    s.child.ctx.setView({ yaw: 50 });
    expect(s.told.view).toHaveBeenCalledWith({ yaw: 50 });
    s.picture();
    expect(s.log.findLast(([n]) => n === "update")[1].view).toEqual({ yaw: 51 });
  });

  test("without a view from the drive the original keeps the one it has", () => {
    const s = setup({ step: (_, n) => ({ values: { turn: n } }) });
    s.picture();
    expect(s.log.findLast(([n]) => n === "update")[1].view).toBeUndefined();
  });

  test("what was drawn stays: it is not stored, and does not start the original again", () => {
    const s = setup({ step: (_, n) => ({ values: { turn: n } }) });
    const input = { cells: [[1, 2]] };
    s.child.ctx.setInput(input);
    s.child.ctx.setValues({ size: 3 });
    s.child.ctx.openVisualization("julia", {});
    for (const fn of [s.told.input, s.told.values, s.told.open]) expect(fn).not.toHaveBeenCalled();
    s.picture();
    expect(s.log.findLast(([n]) => n === "update")[1].input).toBe(input);
  });

  test("the original sees the screen's density as it is now", () => {
    const s = setup();
    expect(s.child.ctx.dpr).toBe(2);
    s.handle.ctx.dpr = 1;
    expect(s.child.ctx.dpr).toBe(1);
  });
});

describe("the life of an instance", () => {
  test("Reset starts the original and the drive again, and not the microphone", () => {
    const s = setup({ step: ({ time }) => ({ values: { turn: time } }) });
    for (let i = 0; i < 30; i++) s.picture([LOUD]);
    s.inst.reset();
    expect(s.count("reset")).toBe(1);
    expect(s.drives[0].reset).toHaveBeenCalledTimes(1);
    expect(s.heard.at(-1)).toMatchObject({ time: 0, bass: 0 });
    expect(s.controller.reset).toHaveBeenCalledTimes(1);
    for (const name of ["action", "destroy", "setPlaying"]) expect(s.controller[name]).not.toHaveBeenCalled();
  });

  test("an original that begins with an empty picture is drawn after some steps, also after Reset", () => {
    const s = setup({ warmUp: 20 });
    const begin = [...Array(20).fill(["step"]), ["render"]];
    expect(s.log).toEqual(begin);
    s.inst.reset();
    expect(s.log.slice(21)).toEqual([["reset"], ...begin]);
  });

  test("Play and Pause reach the microphone, a new size the original", () => {
    const s = setup();
    s.inst.setPlaying(false);
    expect(s.controller.setPlaying).toHaveBeenCalledWith(false);
    s.inst.action("mic");
    expect(s.controller.action).toHaveBeenCalledWith("mic");
    s.inst.resize(640, 480);
    expect(s.log.at(-1)).toEqual(["resize", 640, 480]);
    expect(s.inst.path).toBe("gpu");
  });

  test("the end is the end of both, once", () => {
    const s = setup();
    s.inst.destroy();
    s.inst.destroy();
    expect(s.child.destroy).toHaveBeenCalledTimes(1);
    expect(s.controller.destroy).toHaveBeenCalledTimes(1);
    expect(s.controller.stopListening).toHaveBeenCalledTimes(1);
  });
});
