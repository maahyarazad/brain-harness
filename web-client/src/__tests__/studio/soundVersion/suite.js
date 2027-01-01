// What holds for each of the seven sound versions (specs/010-studio-library-wiki/contracts/sound-version.md §4). The
// original's instance is replaced by one that writes down its calls.
import { afterEach, describe, expect, test, vi } from "vitest";
import { createModuleContext } from "../../../studio/core/moduleContext.js";
import { defaultsOf, validateConfig } from "../../../studio/core/knobs.js";

afterEach(() => vi.restoreAllMocks());

const frame = (o) => ({ timestamp: 0, bass: 0, mid: 0, treble: 0, power: 0, centroid: 1000, onset: false, soundActive: true, ...o });
const power = (o) => frame({ ...o, power: Math.max(o.bass ?? 0, o.mid ?? 0, o.treble ?? 0) });
/** Each range of sound alone, as music has it: a drum twice a second, a held tune, and a hi-hat three times a second. */
export const SOUNDS = {
  silence: () => null,
  bass: (i) => power({ bass: 0.15 + 0.75 * Math.exp(-(i % 30) / 8), onset: i % 30 === 0 }),
  mid: (i) => power({ mid: 0.75 + 0.1 * Math.sin(i / 9) }),
  treble: (i) => power({ treble: i % 20 < 4 ? 0.8 : 0.15 }),
  all: (i) => power({ bass: SOUNDS.bass(i).bass, onset: i % 30 === 0, mid: SOUNDS.mid(i).mid, treble: SOUNDS.treble(i).treble }),
};

/**
 * Plays `parts` ([sound, seconds] each) to a fresh instance.
 * @returns {{ trace: object[], log: object[], inst: object }} for each picture: `values` and `view` of the original, and what
 *   came in it: `steps`, `inject` (a list of points for each call), `events`, `drawn` (updates and renders) and `keys`
 */
export function play(module, base, parts, { values = {}, seed = 7, before } = {}) {
  let now;
  const create = vi.spyOn(base, "create").mockImplementation((canvas, config) => {
    now = { values: config.values, view: config.view };
    return {
      step: () => now.steps++,
      render: () => now.drawn++,
      update(c, keys) {
        now.drawn++;
        now.keys = keys;
        now.values = c.values;
        now.view = c.view ?? now.view;
      },
      inject: (points) => now.inject.push(points),
      pointer: (ev) => void now.events.push(ev),
      reset() {},
      resize() {},
      destroy() {},
    };
  });
  const config = { ...defaultsOf(module), seed };
  config.values = { ...config.values, ...values };
  expect(validateConfig(module, config).replaced).toEqual([]);
  const canvas = document.createElement("canvas");
  canvas.width = 800;
  canvas.height = 600;
  let due = null;
  const { ctx } = createModuleContext({ seed, dpr: 1 });
  ctx.audio = { takeFrames: () => ({ frames: due ? [due] : [], demo: false }), endFrame() {}, report() {}, reset() {}, action() {}, setPlaying() {}, destroy() {}, onSourceChange: () => () => {} };
  const inst = module.create(canvas, config, ctx);
  create.mockRestore();
  const trace = [];
  for (const [sound, seconds] of parts) {
    for (let i = 0; i < seconds * 60; i++) {
      now = { ...now, steps: 0, drawn: 0, keys: [], inject: [], events: [] };
      due = SOUNDS[sound](i);
      before?.(inst, trace.length);
      inst.step();
      inst.render();
      trace.push(now);
    }
  }
  return { trace, inst };
}

export const values = (trace, key) => trace.map((t) => t.values[key]);
export const sum = (list) => list.reduce((a, b) => a + b, 0);

/**
 * @param {object} o
 * @param {object} o.module the sound version
 * @param {object} o.base its original
 * @param {(now: object, before: object) => void} o.calm expects that a picture is as it is in silence
 * @param {Record<"bass" | "mid" | "treble", [(trace: object[]) => number, number]>} o.parts for each range: how much its
 *   part moves (one number for a whole run), and how much more that must be with its sound than in silence
 * @param {(now: object, before: object) => void} o.within expects that a picture stays inside the limits
 * @param {string[]} [o.restarts] settings that would start the original again
 */
export function soundVersionTests({ module, base, calm, parts, within, restarts = [] }) {
  const run = (sounds, options) => play(module, base, sounds, options).trace;
  const each = (trace, check) => trace.forEach((now, i) => i && check(now, trace[i - 1]));
  const RANGES = ["bass", "mid", "treble"];

  describe("the rules of every sound version", () => {
    test("in silence it stays calm for a minute, and still moves", () => {
      const trace = run([["silence", 60]]);
      each(trace, calm);
      const states = trace.map((t) => JSON.stringify([t.values, t.view]));
      expect(new Set(states).size > 1000 || sum(trace.map((t) => t.steps)) > 300).toBe(true);
    });

    test("each range of sound moves its own part, and only that", () => {
      const silent = run([["silence", 10]]);
      for (const range of RANGES) {
        const trace = run([[range, 10]]);
        for (const part of RANGES) {
          const [measure, more] = parts[part];
          const difference = measure(trace) - measure(silent);
          if (part === range) expect(difference, `${range} moves its part`).toBeGreaterThan(more);
          else expect(Math.abs(difference), `${range} leaves the part of ${part}`).toBeLessThan(more / 10);
        }
      }
    });

    test("a strength of 0 switches a range off, and the strongest stays inside the limits", () => {
      const silent = run([["silence", 10]]);
      for (const range of RANGES) {
        const trace = run([[range, 10]], { values: { [range]: 0 } });
        const [measure, more] = parts[range];
        expect(Math.abs(measure(trace) - measure(silent)), range).toBeLessThan(more / 10);
      }
      each(run([["all", 20]], { values: { bass: 3, mid: 3, treble: 3, sensitivity: 3 } }), within);
    });

    test("a higher strength does more", () => {
      for (const range of RANGES) {
        const [measure] = parts[range];
        expect(measure(run([[range, 10]], { values: { [range]: 3 } })), range).toBeGreaterThan(measure(run([[range, 10]], { values: { [range]: 0.3 } })));
      }
    });

    test("2 s after the music it is calm again", () => {
      const trace = run([["all", 10], ["silence", 10]], { values: { bass: 3, mid: 3, treble: 3 } });
      each(trace.slice(12 * 60), calm);
    });

    test("the same sounds and the same seed give the same", () => {
      const sounds = [["all", 10], ["silence", 3]];
      expect(run(sounds)).toEqual(run(sounds));
    });

    test("nothing that would start the original again is changed, and each picture is drawn once", () => {
      const trace = run([["all", 10], ["silence", 3]]);
      expect(new Set(trace.map((t) => t.drawn))).toEqual(new Set([1]));
      const changed = new Set(trace.flatMap((t) => t.keys));
      for (const key of restarts) expect(changed.has(key), key).toBe(false);
    });
  });
}
