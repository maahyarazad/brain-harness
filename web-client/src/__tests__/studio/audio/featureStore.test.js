// specs/006-sync-audio-visual/contracts/feature-dataset.md § The stored dataset, § Export format (task T071;
// the engine field, task T098)
import { describe, expect, test } from "vitest";
import { createFeatureStore, DEFAULT_CAPACITY } from "../../../studio/audio/featureStore.js";

const META = { sampleRate: 44100, fftSize: 1024, hopSize: 512, source: { kind: "file", label: "tone.wav" }, startedAt: "2026-12-03T10:15:00.000Z" };
const HOP_S = 512 / 44100;
const frame = (i, o = {}) => ({
  timestamp: i * HOP_S,
  spectrum: Array.from({ length: 32 }, (_, k) => (k + 1) / 33),
  bass: 0.123456,
  mid: 0.98768,
  treble: 0.5,
  power: 0.7777777,
  centroid: 990.52734,
  onset: i === 0,
  voice: 0.65,
  voiceActive: i > 0,
  ...o,
});

describe("createFeatureStore", () => {
  test("the export is the request's format: its keys first, rounded values, exact key order", () => {
    const s = createFeatureStore(META);
    for (let i = 0; i < 3; i++) s.append(frame(i));
    const json = JSON.parse(JSON.stringify(s.toJSON()));
    expect(Object.keys(json)).toEqual(["sampleRate", "fftSize", "hopSize", "frames", "format", "engine", "source", "startedAt", "window", "bands", "scale", "droppedFromStart"]);
    expect(json).toMatchObject({ sampleRate: 44100, fftSize: 1024, hopSize: 512, format: "sync-audio-visual/features@1", engine: "cpu", source: META.source, startedAt: META.startedAt, window: "hann", droppedFromStart: 0 });
    expect(json.bands).toEqual({ bass: [20, 250], mid: [250, 4000], treble: [4000, 16000], spectrum: { count: 32, minHz: 20, maxHz: 20000, scale: "log" } });
    expect(json.scale).toEqual({ kind: "dbfs-linear", floorDb: -60, ceilingDb: 0 });
    expect(Object.keys(json.frames[0])).toEqual(["timestamp", "spectrum", "bass", "mid", "treble", "power", "centroid", "onset", "voice", "voiceActive"]);
    expect(json.frames[0]).toMatchObject({ timestamp: 0, bass: 0.1235, mid: 0.9877, treble: 0.5, power: 0.7778, centroid: 990.5, onset: true, voice: 0.65, voiceActive: false });
    expect(json.frames[1].voiceActive).toBe(true);
    expect(json.frames[1].timestamp).toBe(0.01161);
    expect(json.frames[2].timestamp).toBe(0.023220);
    expect(json.frames[0].spectrum).toHaveLength(32);
    expect(json.frames[0].spectrum[0]).toBe(0.0303);
  });

  test("the engine: the analyser's \"gpu\" is exported as \"gpu-glsl\", a frame without one counts as \"cpu\", both make \"mixed\"", () => {
    const gpuOnly = createFeatureStore(META);
    gpuOnly.append(frame(0), "gpu");
    gpuOnly.append(frame(1), "gpu");
    expect(gpuOnly.meta.engine).toBe("gpu-glsl");
    expect(gpuOnly.toJSON().engine).toBe("gpu-glsl");
    const cpuOnly = createFeatureStore(META);
    cpuOnly.append(frame(0), "cpu");
    cpuOnly.append(frame(1));
    expect(cpuOnly.meta.engine).toBe("cpu");
    const mixed = createFeatureStore(META);
    mixed.append(frame(0), "gpu");
    mixed.append(frame(1), "cpu");
    expect(mixed.toJSON().engine).toBe("mixed");
    mixed.clear();
    mixed.append(frame(0), "gpu");
    expect(mixed.meta.engine).toBe("gpu-glsl");
  });

  test("timestamps step by hop / sample rate", () => {
    const s = createFeatureStore(META);
    for (let i = 0; i < 100; i++) s.append(frame(i));
    const { frames } = s.toJSON();
    for (let i = 1; i < frames.length; i++) expect(frames[i].timestamp - frames[i - 1].timestamp).toBeCloseTo(HOP_S, 5);
  });

  test("when full, the oldest rows go first and the export says so", () => {
    const s = createFeatureStore({ ...META, capacity: 50 });
    for (let i = 0; i < 60; i++) s.append(frame(i));
    expect(s.size()).toBe(50);
    expect(s.droppedFromStart).toBe(10);
    const json = s.toJSON();
    expect(json.droppedFromStart).toBe(10);
    expect(json.frames[0].timestamp).toBeCloseTo(10 * HOP_S, 5);
    expect(json.frames.at(-1).timestamp).toBeCloseTo(59 * HOP_S, 5);
  });

  test("grows past its first allocation and keeps every row", () => {
    const s = createFeatureStore(META);
    for (let i = 0; i < 10000; i++) s.append(frame(i, { bass: (i % 100) / 100 }));
    expect(s.size()).toBe(10000);
    const { frames } = s.toJSON();
    expect(frames[9999].bass).toBe(0.99);
    expect(frames[4096].timestamp).toBeCloseTo(4096 * HOP_S, 5);
  });

  test("latestAtOrBefore handles exact, between, before-first and after-last times", () => {
    const s = createFeatureStore(META);
    for (let i = 0; i < 10; i++) s.append(frame(i));
    expect(s.latestAtOrBefore(3 * HOP_S).timestamp).toBeCloseTo(3 * HOP_S, 5);
    expect(s.latestAtOrBefore(3.5 * HOP_S).timestamp).toBeCloseTo(3 * HOP_S, 5);
    expect(s.latestAtOrBefore(-1)).toBeNull();
    expect(s.latestAtOrBefore(100).timestamp).toBeCloseTo(9 * HOP_S, 5);
  });

  test("the full 20-minute capacity stays under 20 MB", () => {
    expect(DEFAULT_CAPACITY).toBe(103360);
    const bytes = DEFAULT_CAPACITY * (2 * 8 + 7 * 4 + 32 * 4);
    expect(bytes).toBeLessThan(20 * 1024 * 1024);
  });
});
