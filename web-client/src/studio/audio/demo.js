// The demonstration pulse shown while no audio source is active (specs/006-sync-audio-visual/research.md R16,
// contracts/audio-fluid-module.md §6). Generated feature frames, determined by the step and the seed: a bass
// onset every 45 steps (0.75 s), a slowly rising and falling mid, faint treble, and a centroid that drifts
// from 300 Hz to 3 kHz and back over 20 s. Visitors never see it: it runs only through the hidden `demo` setting,
// to give the catalog pictures something to show. Moved here from audioFluid/ on 2026-12-12, because both Sync
// Audio Visual visualizations (the fluid and the dunes) use it (research R29). Its frames have no voice fields,
// so the level rules count them as voice and take their surges from `onset`.
import { createRng } from "../core/rng.js";

export const DEMO_ONSET_EVERY = 45;
const MID_PERIOD = 600;
const CENTROID_PERIOD = 1200;

let cachedSeed = null;
let phases = null;
function phasesFor(seed) {
  if (cachedSeed !== seed) {
    const r = createRng((seed ^ 0x5eed5eed) >>> 0);
    phases = { onset: Math.floor(r() * DEMO_ONSET_EVERY), mid: r() * 2 * Math.PI, centroid: r() };
    cachedSeed = seed;
  }
  return phases;
}

const triangle = (x) => 1 - Math.abs(2 * (x - Math.floor(x)) - 1); // 0 → 1 → 0 over one period

/** The feature frame for one simulation step (timestamp = step / 60 s). */
export function demoFrame(step, seed = 0) {
  const p = phasesFor(seed);
  const k = (step + p.onset) % DEMO_ONSET_EVERY;
  const bass = 0.12 + 0.75 * Math.exp(-k / 9);
  const mid = 0.5 + 0.3 * Math.sin((2 * Math.PI * step) / MID_PERIOD + p.mid);
  const treble = 0.15;
  const centroid = 300 * 10 ** triangle(step / CENTROID_PERIOD + p.centroid);
  const spectrum = Array.from({ length: 32 }, (_, i) => (i < 8 ? bass * (1 - i / 16) : i < 24 ? mid : treble));
  return {
    timestamp: step / 60,
    spectrum,
    bass,
    mid,
    treble,
    power: Math.min(1, Math.max(bass, mid, treble) * 0.9),
    centroid,
    onset: k === 0,
  };
}
