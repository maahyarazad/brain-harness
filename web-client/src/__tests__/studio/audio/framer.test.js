// @vitest-environment node
// specs/006-sync-audio-visual/contracts/audio-analysis.md § framer.js (task T090): fft.c's framing in the browser.
import { describe, expect, test } from "vitest";
import { createFramer } from "../../../studio/audio/analysis/framer.js";

const make = () => createFramer({ fftSize: 1024, hopSize: 512 });
/** Distinct, exactly representable values, so windows can be compared sample by sample. */
const ramp = (n) => Float32Array.from({ length: n }, (_, i) => (i + 1) / 16384);

describe("createFramer", () => {
  test("the first window is 512 zeros followed by samples 0–511 (fft.c's half-zero start)", () => {
    const input = ramp(512);
    const [w, ...rest] = make().push(input);
    expect(rest).toEqual([]);
    expect(w.index).toBe(0);
    expect(w.endSample).toBe(512);
    expect(w.samples).toHaveLength(1024);
    expect(w.samples.subarray(0, 512).every((v) => v === 0)).toBe(true);
    expect([...w.samples.subarray(512)]).toEqual([...input]);
  });

  test("n samples give floor(n / 512) windows, consecutive from 0, each covering [f·512 − 512, f·512 + 512)", () => {
    const input = ramp(512 * 7 + 300);
    const out = make().push(input);
    expect(out.map((w) => w.index)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(out[3].endSample).toBe(4 * 512);
    expect([...out[3].samples]).toEqual([...input.subarray(2 * 512, 4 * 512)]);
    expect([...out[3].samples.subarray(0, 512)]).toEqual([...out[2].samples.subarray(512)]);
  });

  test.each([1, 3, 7, 4096])("pushing %i samples at a time gives the same windows as one push", (size) => {
    const input = ramp(512 * 9 + 17);
    const whole = make().push(input);
    const framer = make();
    const pieces = [];
    for (let i = 0; i < input.length; i += size) pieces.push(...framer.push(input.subarray(i, i + size)));
    expect(pieces.map((w) => w.index)).toEqual(whole.map((w) => w.index));
    pieces.forEach((w, i) => expect([...w.samples]).toEqual([...whole[i].samples]));
  });

  test("each window owns its samples: changing one does not change the next", () => {
    const [a, b] = make().push(ramp(1024));
    const kept = b.samples[0];
    a.samples.fill(9);
    expect(b.samples[0]).toBe(kept);
  });

  test("reset() returns to zeros and index 0", () => {
    const framer = make();
    framer.push(ramp(2048));
    framer.reset();
    const [w] = framer.push(ramp(512));
    expect(w.index).toBe(0);
    expect(w.samples[0]).toBe(0);
  });
});
