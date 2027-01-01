// Phyllotaxis with sound (specs/010-studio-library-wiki/contracts/sound-version.md §3). It draws for itself, from the
// original's points: no setting of the original can light the outer seeds.
import phyllotaxis from "./index.js";
import { phyllotaxisPoints } from "./kernel.js";
import { BG } from "../_shared/instance.js";
import { clear } from "../_shared/draw.js";
import { createSoundVersion } from "../soundVersion/create.js";
import { follow, reach, wave } from "../soundVersion/motion.js";

const GOLDEN = 137.508;
const DOT = 3;
const SWELL = 0.6; // at most 1.6 times as large

/** The original with a drawing of its own: always as large as the picture, and with `glow` (0 to 1) for its outer third. */
export const seeds = {
  ...phyllotaxis,
  create(canvas, config, ctx) {
    const g = canvas.getContext("2d");
    let cfg = config;
    function render() {
      const { angle, count, spacing, dot, palette, glow } = cfg.values;
      const { width: w, height: h } = canvas;
      clear(g, BG);
      const points = phyllotaxisPoints(count, angle, spacing);
      // Room for the largest dots, so that the whole flower does not shrink when they swell.
      const s = (Math.min(w, h) * 0.48) / (spacing * Math.sqrt(count) + DOT * (1 + SWELL));
      const draw = (i, r) => {
        g.beginPath();
        g.arc(w / 2 + points[i * 2] * s, h / 2 + points[i * 2 + 1] * s, Math.max(0.5, r * s), 0, 2 * Math.PI);
        g.fill();
      };
      for (let i = 0; i < count; i++) {
        g.fillStyle = ctx.color(palette, 0.2 + 0.8 * (i / count));
        draw(i, dot);
      }
      if (glow > 0.01) {
        g.fillStyle = "#ffffff";
        const from = Math.floor((count * 2) / 3);
        for (let i = from; i < count; i++) {
          g.globalAlpha = glow * (0.4 + (0.6 * (i - from)) / (count - from));
          draw(i, dot * (1 + 0.4 * glow));
        }
        g.globalAlpha = 1;
      }
    }
    render();
    return {
      update(c) {
        cfg = c;
        render();
      },
      step() {},
      render,
      resize: render,
      destroy() {},
    };
  },
};

function createDrive() {
  let away = 0; // degrees from the golden angle: with 1,000 seeds, 0.1° turns the outermost by a quarter
  return {
    step({ bass, mid, treble, time }) {
      away = follow(away, 0.25 * reach(mid), 0.25);
      return { values: { angle: GOLDEN + wave(time, 40, -0.04, 0.04, 0.25) + away, dot: DOT * (1 + SWELL * reach(bass)), glow: reach(treble) } };
    },
    reset() {
      away = 0;
    },
  };
}

export default createSoundVersion({
  id: "audio-phyllotaxis",
  base: seeds,
  keep: { count: { min: 50, max: 1500, default: 900 }, spacing: { min: 4, max: 12 }, palette: {} },
  fixed: { glow: 0 },
  moves: { bass: "the dots swell", mid: "the spirals turn", treble: "the edge lights up" },
  presets: [
    { id: "sunflower", name: "Sunflower", values: {} },
    { id: "daisy", name: "Daisy", values: { count: 250, spacing: 5, palette: "candy-pop" } },
    { id: "galaxy", name: "Galaxy", values: { count: 1500, spacing: 9, palette: "twilight" } },
  ],
  thumbnail: { values: { demo: true, count: 500 }, steps: 250 },
  createDrive,
});
