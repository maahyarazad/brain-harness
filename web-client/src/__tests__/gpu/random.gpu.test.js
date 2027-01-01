// Random with the real visualizations (specs/010-studio-library-wiki/contracts/studio-stage.md §5).
import { afterEach, expect, test } from "vitest";
import { createRandomInstance, FADE_MS } from "../../studio/visualizations/random/instance.js";
import { createLoader } from "../../studio/visualizations/random/loader.js";
import { VISUALS } from "../../studio/visualizations/random/visuals.js";
import { createModuleContext } from "../../studio/core/moduleContext.js";
import { imageDiff, makeCanvas } from "./gpuHarness.js";

const live = [];
afterEach(() => {
  for (const { inst, handle } of live.splice(0)) {
    inst.destroy();
    handle.dispose();
  }
});

const loud = { timestamp: 0, spectrum: new Array(32).fill(1), bass: 1, mid: 1, treble: 1, power: 1, centroid: 3000, onset: false, soundActive: true, soundOnset: false };

/** The brightest pixel less the darkest. */
function contrast(canvas) {
  const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
  let [lo, hi] = [765, 0];
  for (let i = 0; i < data.length; i += 4) {
    const sum = data[i] + data[i + 1] + data[i + 2];
    lo = Math.min(lo, sum);
    hi = Math.max(hi, sum);
  }
  return (hi - lo) / 3;
}

async function start(ids, { stay = 6000, frames = [loud] } = {}) {
  const loader = createLoader(ids.map((id) => VISUALS.find((v) => v.id === id)));
  await Promise.all(loader.items.map(loader.load));
  let t = 0;
  let wanted = ids[0];
  const s = {};
  // The one whose turn it is, out of those it may choose from: all but the present one.
  const rng = () => {
    const choices = ids.filter((id) => id !== s.inst?.__debug.current?.item.id);
    return (Math.max(0, choices.indexOf(wanted)) + 0.5) / choices.length;
  };
  const canvas = makeCanvas(160, 120);
  const handle = createModuleContext({ seed: 0, dpr: 1 });
  const controller = {
    active: true, session: null,
    takeFrames: () => ({ frames, demo: false }),
    endFrame() {}, report() {}, reset() {}, action() {}, setPlaying() {}, destroy() {}, onSourceChange: () => () => {},
  };
  s.inst = createRandomInstance({ canvas, config: { values: {}, seed: 0 }, ctx: handle.ctx, controller, loader, rng, now: () => t, minStay: stay, maxStay: stay });
  live.push({ inst: s.inst, handle });
  return Object.assign(s, {
    canvas,
    frame(ms) {
      t += ms;
      s.inst.step();
      s.inst.render();
    },
    next: (id) => (wanted = id),
  });
}

// Two halves, so that they can run at the same time.
const order = VISUALS.map((v) => v.id);
test.each([[order.slice(0, 5)], [order.slice(5)]])("shows %s one after the other, fading, and each gives its graphics context back", async (ids) => {
  const s = await start(ids);
  const debug = s.inst.__debug;
  s.frame(0);
  for (const [i, id] of ids.entries()) {
    const showing = debug.current;
    expect(showing.item.id).toBe(id);
    for (let n = 0; n < 10; n++) s.frame(16);
    expect(contrast(s.canvas), id).toBeGreaterThan(20);
    s.next(ids[(i + 1) % ids.length]);
    while (debug.current === showing) s.frame(1000);
    expect(debug.leaving).toBe(showing);
    for (let ms = 0; ms <= FADE_MS; ms += 1000) s.frame(1000);
    expect(debug.leaving).toBeNull();
    const gl = showing.canvas.getContext("webgl2");
    expect(gl ? gl.isContextLost() : showing.inst.path !== "gpu", id).toBe(true);
  }
});

test("on a slow device the canvas gets smaller, and the picture stays the same", async () => {
  const s = await start(["audio-phyllotaxis"], { stay: 60000, frames: [] });
  s.canvas.width = 640;
  s.canvas.height = 480;
  s.inst.resize(640, 480);
  const { canvas } = s.inst.__debug.current;
  const before = makeCanvas(640, 480);
  let frames = 0;
  while (canvas.width === 640 && frames++ < 60) {
    before.getContext("2d").drawImage(s.canvas, 0, 0);
    s.frame(80); // about twelve pictures a second
  }
  expect([canvas.width, canvas.height]).toEqual([384, 288]);
  expect(contrast(s.canvas)).toBeGreaterThan(20);
  const small = (from) => {
    const c = makeCanvas(160, 120);
    c.getContext("2d").drawImage(from, 0, 0, 160, 120);
    return c;
  };
  expect(imageDiff(small(before), small(s.canvas))).toBeLessThan(8);
});
