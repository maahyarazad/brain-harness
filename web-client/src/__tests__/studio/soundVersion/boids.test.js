import { describe, expect, test } from "vitest";
import module from "../../../studio/visualizations/boids/sound.js";
import base from "../../../studio/visualizations/boids/index.js";
import { createModuleContext } from "../../../studio/core/moduleContext.js";
import { defaultsOf } from "../../../studio/core/knobs.js";
import { installCanvasStub } from "../canvasStub.js";
import { makeCanvas } from "../harness.js";
import { play, soundVersionTests, values } from "./suite.js";

const most = (key) => (trace) => Math.max(...values(trace, key));
const scares = (trace) => trace.flatMap((t) => t.events).filter((e) => e.type === "move");

/** In how many pictures a beat scares the flock. */
const scared = (trace) => {
  let on = false;
  return trace.filter(({ events }) => (on = events.length ? events.at(-1).type === "move" : on)).length;
};

soundVersionTests({
  module,
  base,
  restarts: ["count"],
  calm({ values: v, events }) {
    expect(v.alignment).toBeCloseTo(1, 1);
    expect(v.cohesion).toBeCloseTo(1, 1);
    expect(v.maxSpeed).toBeCloseTo(3, 1);
    expect(events).toEqual([]);
  },
  parts: {
    bass: [scared, 200],
    mid: [most("alignment"), 0.5],
    treble: [most("maxSpeed"), 1],
  },
  within({ values: v }) {
    expect(v.alignment).toBeLessThanOrEqual(2);
    expect(v.cohesion).toBeLessThanOrEqual(1.6);
    expect(v.maxSpeed).toBeLessThanOrEqual(6);
  },
});

describe("the pointer", () => {
  const move = { type: "move", x: 100, y: 100, shiftKey: false };
  const on = (inst, i) => i === 0 && inst.pointer(move);

  test("without one, a beat scares the flock from some place at the edge for about 0.3 s", () => {
    const { trace } = play(module, base, [["bass", 3]]);
    const events = trace.flatMap((t, i) => t.events.map((e) => [i, e]));
    expect(events.map(([, e]) => e.type).slice(0, 4)).toEqual(["move", "leave", "move", "leave"]);
    expect(events[0][1].shiftKey).toBe(true);
    expect(events[1][0] - events[0][0]).toBe(16);
    for (const { x, y } of scares(trace)) expect([0, 800].includes(x) || [0, 600].includes(y)).toBe(true);
    expect(new Set(scares(trace).map((e) => `${e.x} ${e.y}`)).size).toBe(6);
  });

  test("beats do not take its place: they make the flock faster instead", () => {
    const { trace } = play(module, base, [["bass", 3]], { before: on });
    expect(trace.flatMap((t) => t.events)).toEqual([move]); // the visitor's own
    const speed = values(trace, "maxSpeed");
    expect(Math.max(...speed)).toBeCloseTo(4.5, 1);
    expect(Math.min(...speed)).toBeCloseTo(3, 1);
    expect(speed.filter((v) => v > 4).length).toBe(6 * 16);
  });

  test("coming in during a scare, it is not sent away again; gone, the beats scare as before", () => {
    const { trace } = play(module, base, [["bass", 4]], {
      before(inst, i) {
        if (i === 5) inst.pointer(move);
        if (i === 100) inst.pointer({ type: "leave", x: 0, y: 0 });
      },
    });
    const events = trace.flatMap((t, i) => t.events.map((e) => [i, e.type]));
    expect(events.slice(0, 3)).toEqual([[0, "move"], [5, "move"], [100, "leave"]]);
    expect(events[3]).toEqual([120, "move"]);
  });

  test("switched off, no beat comes in its place", () => {
    const { trace } = play(module, base, [["bass", 3]], { values: { pointerMode: "off" } });
    expect(scares(trace)).toEqual([]);
    expect(Math.max(...values(trace, "maxSpeed"))).toBeCloseTo(4.5, 1);
  });

  test.each([["without", []], ["with", [{ timestamp: 0, bass: 0.9, mid: 0.9, treble: 0.9, power: 0.9, centroid: 900, onset: true, soundActive: true }]]])(
    "%s sound the flock comes to the pointer, and flees with Shift",
    (_, frames) => {
      installCanvasStub();
      const distance = (shiftKey) => {
        const { ctx } = createModuleContext({ seed: 2, dpr: 1, gpuForced: "off" });
        ctx.audio = { takeFrames: () => ({ frames }), endFrame() {}, report() {}, destroy() {}, onSourceChange: () => () => {} };
        const config = defaultsOf(module);
        const inst = module.create(makeCanvas(400, 300), { ...config, seed: 2, values: { ...config.values, count: 60, separation: 0 } }, ctx);
        for (let i = 0; i < 150; i++) {
          inst.pointer({ type: "move", x: 200, y: 150, shiftKey });
          inst.step();
        }
        const { pos, count } = inst.__debug.original.__readState();
        let sum = 0;
        for (let i = 0; i < count; i++) sum += Math.hypot(pos[i * 2] - 2 / 3, pos[i * 2 + 1] - 0.5);
        return sum / count;
      };
      expect(distance(false)).toBeLessThan(0.3);
      expect(distance(true)).toBeGreaterThan(distance(false) + 0.15);
    }
  );
});
