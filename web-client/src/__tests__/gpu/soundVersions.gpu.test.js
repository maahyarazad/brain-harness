// The seven visualizations that got sound, with the real shaders (specs/010-studio-library-wiki/contracts/sound-version.md).
import { afterEach, beforeAll, describe, expect, test } from "vitest";
import { CATALOG } from "../../studio/catalog.js";
import { withQuality } from "../../studio/core/quality.js";
import { createModuleContext } from "../../studio/core/moduleContext.js";
import { configFor, finish, imageDiff, lose, makeCanvas, restore, settle } from "./gpuHarness.js";

const RANGES = ["bass", "mid", "treble"];
const SIZE = [320, 240];
/** Sounds as music has them: a drum twice a second, a held tune, and a hi-hat three times a second. */
const SOUNDS = {
  bass: (i) => 0.15 + 0.75 * Math.exp(-(i % 30) / 8),
  mid: (i) => 0.75 + 0.1 * Math.sin(i / 9),
  treble: (i) => (i % 20 < 4 ? 0.8 : 0.15),
};

const runs = [];
afterEach(() => runs.splice(0).forEach(finish));

/** An instance that hears `sounds` (names of ranges), with the demonstration off. */
function open(module, sounds, { processor = false } = {}) {
  let i = 0;
  const audio = {
    takeFrames() {
      const levels = Object.fromEntries(RANGES.map((r) => [r, sounds.includes(r) ? SOUNDS[r](i) : 0]));
      const onset = sounds.includes("bass") && i % 30 === 0;
      i++;
      return { frames: sounds.length ? [{ timestamp: 0, ...levels, power: Math.max(...Object.values(levels)), centroid: 1000, onset, soundActive: true }] : [], demo: false };
    },
    onSourceChange: () => () => {},
    ...Object.fromEntries(["endFrame", "report", "reset", "action", "setPlaying", "destroy"].map((name) => [name, () => {}])),
  };
  const canvas = makeCanvas(...SIZE);
  const handle = createModuleContext({ seed: 3, dpr: 1, ...(processor ? { gpuForced: "off" } : {}) });
  handle.ctx.audio = audio;
  const inst = module.create(canvas, configFor(module, null, 3), handle.ctx);
  runs.push({ inst, canvas, handle });
  expect(inst.unsupported).toBeFalsy();
  inst.render();
  return runs.at(-1);
}
const moment = () => new Promise((r) => setTimeout(r, 60));
const snap = (canvas) => {
  const c = makeCanvas(...SIZE);
  c.getContext("2d").drawImage(canvas, 0, 0);
  return c;
};
/** Waits until the picture of the present step is there. The Julia set's sharp one, which comes in a pause, is not meant. */
const drawn = async (r) => {
  await r.handle.ctx.idle();
  const { isFree } = r.inst.__debug.original;
  if (!isFree) return r.inst.isBusy() ? settle(r) : undefined;
  while (!isFree()) await new Promise((done) => setTimeout(done, 5));
  r.inst.render();
};
/** Plays `steps` steps and gives the pictures after each of the last `SHOTS`, apart by a quarter of a second. */
const SHOTS = 4;
async function play(r, steps) {
  const shots = [];
  for (let i = 1; i <= steps; i++) {
    r.inst.step();
    const left = steps - i;
    const shot = left % 15 === 0 && left < SHOTS * 15;
    if (i % 5 === 0 || shot) r.inst.render();
    if (!shot) continue;
    await drawn(r);
    shots.push(snap(r.canvas));
  }
  return shots;
}
const apart = (a, b) => a.reduce((sum, shot, i) => sum + imageDiff(shot, b[i], { w: 160, h: 120 }), 0) / a.length;

test("when the sound pauses, the Julia set gets as sharp as its original", async () => {
  const entry = (id) => CATALOG.find((e) => e.id === id).load();
  const [sound, original] = (await Promise.all(["audio-julia", "julia"].map(entry))).map((m) => m.default);
  const r = open(withQuality(sound), ["mid"]);
  while (r.inst.__debug.stats().live < 4) {
    r.inst.step();
    r.inst.render();
    await new Promise(requestAnimationFrame);
  }
  await settle(r);
  const { cRe, cIm } = r.inst.__debug.shown();
  const handle = createModuleContext({ seed: 3, dpr: 1 });
  const canvas = makeCanvas(...SIZE);
  const config = configFor(original, null, 3, { iterations: 200 });
  const inst = original.create(canvas, { ...config, values: { ...config.values, cRe, cIm } }, handle.ctx); // c as it is, not rounded to a step
  runs.push({ inst, canvas, handle });
  await settle(runs.at(-1));
  expect(imageDiff(r.canvas, canvas, { w: 320, h: 240 })).toBeLessThan(0.5);
});

describe.each(CATALOG.filter((e) => e.original).map((e) => [e.id, e]))("%s", (id, entry) => {
  let module;
  beforeAll(async () => {
    module = withQuality((await entry.load()).default);
  });

  test("it moves in silence, and each range of sound alone changes the picture", async () => {
    const silent = open(module, []);
    await drawn(silent);
    const first = snap(silent.canvas);
    const quiet = await play(silent, 180);
    const moved = imageDiff(first, quiet.at(-1), { w: 160, h: 120 });
    const by = {};
    for (const range of RANGES) by[range] = apart(quiet, await play(open(module, [range]), 180));
    console.log(`[${id}] silence moves it by ${moved.toFixed(2)}; against silence: ${RANGES.map((r) => `${r} ${by[r].toFixed(2)}`).join(", ")}`);
    expect(moved).toBeGreaterThan(0.3);
    for (const range of RANGES) expect(by[range], range).toBeGreaterThan(0.3);
  });

  test("a lost graphics context comes back with a picture, and it goes on", async () => {
    const r = open(module, ["bass"]);
    await play(r, 60);
    const gl = r.inst.__debug.gpu?.gl;
    if (!gl) return expect(r.inst.path).not.toBe("gpu"); // drawn without the graphics card: nothing to lose
    await lose(r.canvas, gl);
    await moment();
    expect(() => {
      r.inst.step();
      r.inst.render();
    }).not.toThrow();
    await restore(r.canvas);
    await moment();
    const [back] = (await play(r, 60)).slice(-1);
    const empty = makeCanvas(...SIZE);
    expect(imageDiff(back, empty)).toBeGreaterThan(0.5);
    const later = (await play(r, 60)).at(-1);
    expect(imageDiff(back, later, { w: 160, h: 120 })).toBeGreaterThan(0.1);
  });

  test("without a graphics card it is drawn by the processor, and sound changes it there too", async () => {
    const noWorkers = globalThis.__STUDIO_NO_WORKERS__;
    globalThis.__STUDIO_NO_WORKERS__ = true;
    try {
      const silent = open(module, [], { processor: true });
      expect(silent.inst.path ?? "processor").not.toBe("gpu");
      const quiet = await play(silent, 90);
      const loud = await play(open(module, RANGES, { processor: true }), 90);
      expect(apart(quiet, loud)).toBeGreaterThan(0.3);
    } finally {
      globalThis.__STUDIO_NO_WORKERS__ = noWorkers;
    }
  });
});
