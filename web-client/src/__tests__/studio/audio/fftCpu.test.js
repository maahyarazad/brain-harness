// @vitest-environment node
// specs/006-sync-audio-visual/contracts/audio-analysis.md § fftCpu.js and § Parity (task T091): the CPU engine
// against fft.c's own output (the committed fixture), and its known answers.
import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createCpuFft, windowTable, twiddleTable } from "../../../studio/audio/analysis/fftCpu.js";
import { createFramer } from "../../../studio/audio/analysis/framer.js";
import { paritySignal, PARITY_SAMPLES } from "../../../studio/audio/analysis/testSignal.js";
import { ANALYSIS } from "../../../studio/audio/analysis/config.js";
import { readParityFixture, withinParity } from "../../helpers/parityFixture.js";

const FULL = 1023 / 4; // raw magnitude of a full-scale sine at a bin centre
const cpu = createCpuFft({ fftSize: 1024 });

/** A steady sine filling a whole window (window 2 of a 2048-sample stream). */
function sineWindow(freq, amplitude = 1) {
  const s = Float32Array.from({ length: 2048 }, (_, n) => amplitude * Math.sin((2 * Math.PI * freq * n) / 44100));
  return createFramer({ fftSize: 1024, hopSize: 512 }).push(s)[2].samples;
}
const peakBin = (m) => m.reduce((best, v, k) => (v > m[best] ? k : best), 0);

describe("parity with fft.c (FR-033, SC-012)", () => {
  test("the fixture is intact: 86 frames × 513 bins, and its SHA-256 is the sidecar's", () => {
    const { frames, sidecar, sha256, byteLength } = readParityFixture();
    expect(byteLength).toBe(86 * 513 * 4);
    expect(frames).toHaveLength(86);
    expect(sidecar).toMatchObject({ frames: 86, bins: 513, signal: "paritySignal@1" });
    expect(sha256).toBe(sidecar.sha256);
  });

  test("every bin of every frame matches fft.c within 1e-3 + 1e-4·|value|", () => {
    const { frames } = readParityFixture();
    const windows = createFramer(ANALYSIS).push(paritySignal());
    expect(windows).toHaveLength(frames.length);
    let worst = { excess: -Infinity };
    windows.forEach((w, f) => {
      const got = cpu.analyse(w.samples);
      for (let k = 0; k < 513; k++) {
        const excess = Math.abs(got[k] - frames[f][k]) - (1e-3 + 1e-4 * Math.abs(frames[f][k]));
        if (excess > worst.excess) worst = { excess, f, k, got: got[k], ref: frames[f][k] };
      }
    });
    expect(worst.excess, `worst bin ${JSON.stringify(worst)}`).toBeLessThanOrEqual(0);
    expect(withinParity(1, 1)).toBe(true);
  });
});

describe("known answers (contracts/fft-program.md § Tests of the program)", () => {
  test("a 1 kHz full-scale sine peaks at bin 23, between 0.85 × 255.75 and 255.75", () => {
    const m = cpu.analyse(sineWindow(1000));
    expect(peakBin(m)).toBe(23);
    expect(m[23]).toBeGreaterThanOrEqual(0.85 * FULL);
    expect(m[23]).toBeLessThanOrEqual(FULL + 1e-3);
  });

  test("a sine at bin 23's centre (990.5 Hz) reads 255.75 ± 0.5", () => {
    const m = cpu.analyse(sineWindow((23 * 44100) / 1024));
    expect(Math.abs(m[23] - FULL)).toBeLessThanOrEqual(0.5);
  });

  test("silence stays under 1e-3, and a constant 1.0 gives Σw = 511.5 at bin 0", () => {
    expect(cpu.analyse(new Float32Array(1024)).every((v) => v < 1e-3)).toBe(true);
    expect(cpu.analyse(new Float32Array(1024).fill(1))[0]).toBeCloseTo(511.5, 3);
  });

  test("the same input gives the same output, into a caller's array without allocating", () => {
    const w = sineWindow(440, 0.5);
    const out = new Float32Array(513);
    expect(cpu.analyse(w, out)).toBe(out);
    expect([...cpu.analyse(w)]).toEqual([...out]);
  });
});

describe("the shared tables and the numbers of fft.c", () => {
  test("ANALYSIS equals fft.c's default window and hop", () => {
    const source = readFileSync(fileURLToPath(new URL("../../../../../fft.c", import.meta.url)), "utf8");
    expect(source).toMatch(/#define DEFAULT_N\s+1024\b/);
    expect(source).toMatch(/#define DEFAULT_HOP\s+512\b/);
    expect(ANALYSIS).toMatchObject({ sampleRate: 44100, fftSize: 1024, hopSize: 512, bins: 513, window: "hann-symmetric", magnitude: "raw" });
    expect(Object.isFrozen(ANALYSIS)).toBe(true);
    expect(PARITY_SAMPLES).toBe(44100);
  });

  test("the symmetric Hann window starts and ends at 0 and sums to (N − 1)/2", () => {
    const w = windowTable(1024);
    expect(w).toBeInstanceOf(Float64Array);
    expect(w[0]).toBe(0);
    expect(w[1023]).toBe(0);
    expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(511.5, 9);
  });

  test("twiddles are cos and sin of −2πm/N, interleaved, for m < N/2", () => {
    const tw = twiddleTable(1024);
    expect(tw).toHaveLength(1024);
    expect(tw[0]).toBe(1);
    expect(Math.abs(tw[1])).toBe(0);
    expect(tw[2 * 256]).toBeCloseTo(0, 12);
    expect(tw[2 * 256 + 1]).toBeCloseTo(-1, 12);
  });
});
