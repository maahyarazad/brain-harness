// Which sounds move the pictures (specs/009-sound-kaleidoscope-downloads: SC-001 to SC-003 and
// contracts/sound-detection.md), with whole sounds. Single spectra are in features.test.js.
import { describe, expect, test, vi } from "vitest";
import { createFeatureExtractor } from "../../../studio/audio/features.js";
import { SIZES, atLevel, detect, mix, share, soundsAt } from "../../helpers/sounds.js";

vi.setConfig({ testTimeout: 30000 }); // up to 40 s of sound each, beside many other files

const QUIET_ROOM = -55;
/** The steady rumble that the user's microphone records. */
const RUMBLE = -28;

describe.each(SIZES)("$sampleRate Hz, $fftSize samples", (size) => {
  const rate = size.sampleRate;
  const s = soundsAt(rate);
  const room = s.pink(20);
  const rumble = s.rumble(20);
  const over = (sound, soundDb, background = room, backgroundDb = QUIET_ROOM, leadS = 3) =>
    detect(mix(sound, background, { rate, soundDb, backgroundDb, leadS }), size);
  /** The share that counts in each 5 seconds after `from`. */
  const parts = (frames, from, seconds) => Array.from({ length: seconds / 5 }, (_, i) => share(frames, from + 5 * i, from + 5 * i + 5));

  describe("music and other sounds count for as long as they last (SC-001)", () => {
    test("a note held for 8 s", () => {
      expect(share(over(s.note(8), -25), 3.1, 10.9)).toBeGreaterThan(0.95);
    });

    test("singing without a pause for 30 s", () => {
      expect(share(over(s.singing(30), -25), 3.1, 32.9)).toBeGreaterThan(0.95);
    });

    test("a song for 30 s, to its end", () => {
      for (const part of parts(over(s.song(30), -25), 3, 30)) expect(part).toBeGreaterThan(0.6);
    });

    test("a song that plays already when the microphone starts", () => {
      const [first, ...later] = parts(over(s.song(30), -25, room, QUIET_ROOM, 0), 0, 30);
      expect(first).toBeGreaterThan(0.3);
      for (const part of later) expect(part).toBeGreaterThan(0.6);
    });

    test.each([
      ["beat", ["bass", "treble"]],
      ["song", ["bass", "mid", "treble"]],
    ])("a %s that goes on and on does not pass for steady noise: it moves the picture as much at the end", (kind, keys) => {
      const frames = over(s[kind](40), -25);
      const mean = (from, to, key) => {
        const part = frames.filter((f) => f.timestamp >= from && f.timestamp < to);
        return part.reduce((sum, f) => sum + f.above[key], 0) / part.length;
      };
      for (const key of keys) expect(mean(33, 43, key) / mean(4, 12, key), key).toBeGreaterThan(0.9);
    });

    test("speech, with its pauses", () => {
      for (const part of parts(over(s.speech(30), -28), 3, 30)) expect(part).toBeGreaterThan(0.7);
    });

    test("every single clap", () => {
      const frames = over(s.claps(10), -30);
      for (let n = 0; n < 10; n++) expect(share(frames, 3 + n, 3.3 + n), `clap ${n + 1}`).toBeGreaterThan(0);
    });

    test("speech, singing and a song over steady rumble as loud as they are", () => {
      expect(share(over(s.speech(10), -28, rumble, RUMBLE), 3.1, 12.9)).toBeGreaterThan(0.7);
      expect(share(over(s.singing(10), -25, rumble, RUMBLE), 3.1, 12.9)).toBeGreaterThan(0.95);
      for (const part of parts(over(s.song(30), -25, rumble, RUMBLE), 3, 30)) expect(part).toBeGreaterThan(0.6);
    });

    test("and the picture rests within a second after the end", () => {
      const frames = detect(mix(Float64Array.from([...s.song(10), ...new Float64Array(5 * rate)]), room, { rate, soundDb: -25, backgroundDb: QUIET_ROOM }), size);
      expect(share(frames, 14, 18)).toBe(0);
    });
  });

  describe("the room's steady noise never counts (SC-002)", () => {
    test.each(["white", "pink", "rumble", "fan"])("%s, soft and loud, for 40 s", (kind) => {
      for (const db of [-50, -30]) {
        const frames = detect(Float32Array.from(atLevel(s[kind](40), db)), size);
        expect(frames.filter((f) => f.soundActive || f.soundOnset)).toHaveLength(0);
      }
    });

    test("a tone that is there from the start and never changes", () => {
      expect(share(detect(Float32Array.from(s.tone(20), (v) => v / 2), size))).toBe(0);
    });

    test("silence without any noise, before the first real sound and alone", () => {
      const start = new Float32Array(2 * rate);
      expect(share(detect(start, size))).toBe(0);
      const frames = detect(Float32Array.from([...start, ...atLevel(s.pink(10), -35)]), size);
      expect(share(frames)).toBe(0);
    });
  });

  test("a fan that is switched on is background after 15 s at most (SC-003)", () => {
    const frames = over(s.fan(30), -30);
    expect(share(frames, 3.1, 8)).toBeGreaterThan(0.95); // at first it is a new sound
    expect(share(frames, 18, 33)).toBe(0);
    // and a voice over it counts
    const both = Float64Array.from(atLevel(s.fan(30), -30), (v, i) => v + (i > 20 * rate ? 0.1 * Math.sin((2 * Math.PI * 800 * i) / rate) : 0));
    expect(share(detect(mix(both, room, { rate, soundDb: -25, backgroundDb: QUIET_ROOM }), size), 23.2, 25)).toBe(1);
  });

  test("nothing counts before the first quarter of a second has set the background", () => {
    const frames = detect(Float32Array.from(atLevel(s.speech(1), -20)), size);
    expect(share(frames, 0, 0.25)).toBe(0);
  });

  test("reset() forgets the background, so the next room is learned from its start", () => {
    const extract = createFeatureExtractor(size);
    detect(Float32Array.from(atLevel(room, QUIET_ROOM)), size, extract);
    const loud = Float32Array.from(atLevel(s.fan(5), -30));
    extract.reset();
    expect(share(detect(loud, size, extract))).toBe(0);
  });

  test("the rumble under a sound adds nothing to the levels that move the picture", () => {
    const median = (frames, level) => {
      const sorted = frames.filter((f) => f.timestamp > 4).map(level).sort((a, b) => a - b);
      return sorted[sorted.length >> 1];
    };
    const melody = Float64Array.from({ length: 10 * rate }, (_, i) => Math.sin((2 * Math.PI * [900, 1000, 1200][Math.floor(i / rate / 0.3) % 3] * i) / rate));
    const frames = over(melody, -25, rumble, RUMBLE);
    expect(share(frames, 4, 13)).toBe(1);
    expect(median(frames, (f) => f.bass)).toBeGreaterThan(0.5); // what the microphone measures
    expect(median(frames, (f) => f.above.bass)).toBeLessThan(0.45);
    expect(median(frames, (f) => f.above.mid)).toBeCloseTo(median(frames, (f) => f.mid), 1);
  });
});

test("softer sounds count when a visualization asks for it (FR-006)", () => {
  const [size] = SIZES;
  const s = soundsAt(size.sampleRate);
  const soft = mix(s.singing(6), s.pink(9), { rate: size.sampleRate, soundDb: -50, backgroundDb: -75 });
  expect(share(detect(soft, size))).toBe(0);
  expect(share(detect(soft, { ...size, soundGate: () => -55 }), 3.1, 8.9)).toBeGreaterThan(0.95);
});
