// The stored feature dataset (specs/006-sync-audio-visual/contracts/feature-dataset.md, data-model.md §2.5):
// every feature frame of one audio session, in the browser, kept column-wise in typed arrays. When it is full
// (20 minutes at the default settings), the oldest rows are dropped first. toJSON() is the download, in the
// request's format: sampleRate, fftSize, hopSize, frames[{ timestamp, spectrum, bass, mid, treble, … }].
import { BANDS, SPECTRUM_BANDS, SPECTRUM_MIN_HZ, SPECTRUM_MAX_HZ, FLOOR_DB } from "./features.js";

export const DEFAULT_CAPACITY = 103360; // 20 min × 60 s × 44100 / 512
const SCALARS = ["timestamp", "bass", "mid", "treble", "power", "centroid", "onset", "voice", "voiceActive"];

const sig4 = (x) => (x === 0 ? 0 : Number(x.toPrecision(4)));
const round = (x, step) => Math.round(x / step) * step;
const tidy = (x, decimals) => Number(x.toFixed(decimals));

/**
 * @param {{ sampleRate: number, fftSize: number, hopSize: number, source?: { kind: string, label: string },
 *           startedAt?: string, capacity?: number }} meta
 */
export function createFeatureStore({ sampleRate, fftSize, hopSize, source = { kind: "file", label: "" }, startedAt = new Date().toISOString(), capacity = DEFAULT_CAPACITY }) {
  // Timestamps and centroids need double precision; the 0..1 levels do not (about 17 MB in all when full).
  // The arrays start small and double as rows arrive, up to `capacity`; only then does the ring wrap.
  let allocated = 0;
  let cols = null;
  let spectrum = null;
  let start = 0; // ring index of the oldest row (0 until the store is full)
  let size = 0;
  let droppedFromStart = 0;
  // Frames per analysis engine (specs/006-sync-audio-visual contracts/feature-dataset.md: the export's `engine`).
  let gpuFrames = 0;
  let cpuFrames = 0;

  function grow(rows) {
    const next = Object.fromEntries(SCALARS.map((k) => [k, k === "timestamp" || k === "centroid" ? new Float64Array(rows) : new Float32Array(rows)]));
    const nextSpectrum = new Float32Array(rows * SPECTRUM_BANDS);
    if (cols) {
      for (const k of SCALARS) next[k].set(cols[k].subarray(0, size));
      nextSpectrum.set(spectrum.subarray(0, size * SPECTRUM_BANDS));
    }
    cols = next;
    spectrum = nextSpectrum;
    allocated = rows;
  }
  grow(Math.min(capacity, 4096));

  const ring = (i) => (start + i) % capacity;

  /** `engine` is the analyser's "gpu" or "cpu" (or "gpu-glsl"); a frame without one counts as "cpu". */
  function append(frame, engine = "cpu") {
    if (engine === "gpu" || engine === "gpu-glsl") gpuFrames++;
    else cpuFrames++;
    if (size === allocated && allocated < capacity) grow(Math.min(capacity, allocated * 2));
    let slot;
    if (size < capacity) {
      slot = ring(size);
      size++;
    } else {
      slot = start;
      start = (start + 1) % capacity;
      droppedFromStart++;
    }
    cols.timestamp[slot] = frame.timestamp;
    cols.bass[slot] = frame.bass;
    cols.mid[slot] = frame.mid;
    cols.treble[slot] = frame.treble;
    cols.power[slot] = frame.power;
    cols.centroid[slot] = frame.centroid;
    cols.onset[slot] = frame.onset ? 1 : 0;
    cols.voice[slot] = frame.voice ?? 0;
    cols.voiceActive[slot] = frame.voiceActive ? 1 : 0;
    spectrum.set(frame.spectrum.slice(0, SPECTRUM_BANDS), slot * SPECTRUM_BANDS);
  }

  function row(i) {
    const s = ring(i);
    return {
      timestamp: tidy(round(cols.timestamp[s], 1e-6), 6),
      spectrum: Array.from(spectrum.subarray(s * SPECTRUM_BANDS, (s + 1) * SPECTRUM_BANDS), sig4),
      bass: sig4(cols.bass[s]),
      mid: sig4(cols.mid[s]),
      treble: sig4(cols.treble[s]),
      power: sig4(cols.power[s]),
      centroid: tidy(round(cols.centroid[s], 0.1), 1),
      onset: cols.onset[s] === 1,
      voice: sig4(cols.voice[s]),
      voiceActive: cols.voiceActive[s] === 1,
    };
  }

  /** The newest row at or before `t` seconds, or null. */
  function latestAtOrBefore(t) {
    let lo = 0;
    let hi = size - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (cols.timestamp[ring(mid)] <= t) {
        found = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return found < 0 ? null : row(found);
  }

  const engineName = () => (gpuFrames && cpuFrames ? "mixed" : gpuFrames ? "gpu-glsl" : "cpu");
  const meta = {
    sampleRate,
    fftSize,
    hopSize,
    source,
    startedAt,
    get engine() {
      return engineName();
    },
  };
  return {
    meta,
    append,
    size: () => size,
    get droppedFromStart() {
      return droppedFromStart;
    },
    latestAtOrBefore,
    clear() {
      gpuFrames = 0;
      cpuFrames = 0;
      cols = null;
      spectrum = null;
      start = 0;
      size = 0;
      droppedFromStart = 0;
      grow(Math.min(capacity, 4096));
    },
    /** The download. Key order: the request's four top-level keys and five frame keys come first. */
    toJSON() {
      const frames = new Array(size);
      for (let i = 0; i < size; i++) frames[i] = row(i);
      return {
        sampleRate,
        fftSize,
        hopSize,
        frames,
        format: "sync-audio-visual/features@1",
        engine: engineName(),
        source,
        startedAt,
        window: "hann",
        bands: { ...Object.fromEntries(Object.entries(BANDS).map(([k, v]) => [k, [...v]])), spectrum: { count: SPECTRUM_BANDS, minHz: SPECTRUM_MIN_HZ, maxHz: Math.min(SPECTRUM_MAX_HZ, sampleRate / 2), scale: "log" } },
        scale: { kind: "dbfs-linear", floorDb: FLOOR_DB, ceilingDb: 0 },
        droppedFromStart,
      };
    },
  };
}
