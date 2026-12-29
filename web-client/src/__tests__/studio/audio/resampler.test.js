// specs/006-sync-audio-visual/contracts/audio-client.md § resampler.js (task T008)
import { describe, expect, test } from "vitest";
import { createResampler } from "../../../studio/audio/resampler.js";

const sine = (f, rate, n, phase = 0) => Float32Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * f * i) / rate + phase));

/** Power of `x` at frequency f (a single-bin DFT). */
function powerAt(x, f, rate) {
  let re = 0;
  let im = 0;
  for (let i = 0; i < x.length; i++) {
    const a = (2 * Math.PI * f * i) / rate;
    re += x[i] * Math.cos(a);
    im -= x[i] * Math.sin(a);
  }
  return (re * re + im * im) / x.length;
}

describe("createResampler", () => {
  test("48 kHz → 44.1 kHz keeps a 1 kHz tone at 1 kHz", () => {
    const rs = createResampler({ fromRate: 48000, toRate: 44100 });
    const out = rs.push(sine(1000, 48000, 48000));
    const at1k = powerAt(out, 1000, 44100);
    for (const f of [900, 1088.4, 1100, 500, 2000]) expect(at1k).toBeGreaterThan(powerAt(out, f, 44100) * 50);
  });

  test("one second of input gives 44100 ± 1 samples", () => {
    const rs = createResampler({ fromRate: 48000, toRate: 44100 });
    let total = 0;
    for (let i = 0; i < 100; i++) total += rs.push(new Float32Array(480)).length;
    expect(Math.abs(total - 44100)).toBeLessThanOrEqual(1);
  });

  test("splitting the input anywhere gives the same output", () => {
    const input = sine(440, 48000, 400, 0.3);
    const whole = createResampler({ fromRate: 48000, toRate: 44100 }).push(input);
    for (let cut = 1; cut < input.length; cut += 7) {
      const rs = createResampler({ fromRate: 48000, toRate: 44100 });
      const a = rs.push(input.subarray(0, cut));
      const b = rs.push(input.subarray(cut));
      const joined = new Float32Array(a.length + b.length);
      joined.set(a);
      joined.set(b, a.length);
      expect(joined.length).toBe(whole.length);
      for (let i = 0; i < whole.length; i++) expect(Math.abs(joined[i] - whole[i])).toBeLessThan(1e-6);
    }
  });

  test("equal rates pass the samples through unchanged", () => {
    const rs = createResampler({ fromRate: 44100, toRate: 44100 });
    const input = sine(300, 44100, 128);
    const out = rs.push(input);
    expect(Array.from(out)).toEqual(Array.from(input));
    expect(out).not.toBe(input);
  });

  test("upsampling 22.05 kHz → 44.1 kHz doubles the length and interpolates", () => {
    const rs = createResampler({ fromRate: 22050, toRate: 44100 });
    const out = rs.push(Float32Array.from([0, 1, 0, -1, 0]));
    expect(out.slice(0, 7).map((v) => Math.round(v * 100) / 100)).toEqual(Float32Array.from([0, 0.5, 1, 0.5, 0, -0.5, -1]));
  });

  test("reset() forgets the carried position and sample", () => {
    const rs = createResampler({ fromRate: 48000, toRate: 44100 });
    const input = sine(700, 48000, 300);
    const first = rs.push(input);
    rs.push(sine(123, 48000, 77));
    rs.reset();
    expect(Array.from(rs.push(input))).toEqual(Array.from(first));
  });

  test("down to 22,050 Hz: voice sounds keep their level, and a 15 kHz tone does not come back as a false one", () => {
    for (const from of [44100, 48000]) {
      const level = (f) => {
        const out = createResampler({ fromRate: from, toRate: 22050 }).push(sine(f, from, from)).slice(200);
        return Math.sqrt((2 * out.reduce((a, v) => a + v * v, 0)) / out.length);
      };
      for (const f of [100, 1000, 4000]) expect(level(f), `${f} Hz from ${from}`).toBeGreaterThan(0.94);
      expect(level(15000), `15 kHz from ${from}`).toBeLessThan(0.01);
    }
  });
});
