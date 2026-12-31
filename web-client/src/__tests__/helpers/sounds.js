// Sounds for the tests of the sound detector (specs/009-sound-kaleidoscope-downloads/contracts/sound-detection.md): made
// here, the same at every run, at any sample rate. No recordings and no Math.random.
import { createCpuFft } from "../../studio/audio/analysis/fftCpu.js";
import { createFeatureExtractor } from "../../studio/audio/features.js";
import { createRng } from "../../studio/core/rng.js";

/** The size the website and the apps use, and the earlier one: the detector must behave alike with both. */
export const SIZES = [
  { sampleRate: 22050, fftSize: 512, hopSize: 256 },
  { sampleRate: 44100, fftSize: 1024, hopSize: 512 },
];

const TAU = 2 * Math.PI;

/** Every sound as a function of its length in seconds. How loud it is, is up to mix(). */
export function soundsAt(rate, seed = 1) {
  const rng = createRng(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(TAU * rng());
  const make = (seconds, f) => Float64Array.from({ length: Math.round(rate * seconds) }, (_, i) => f(i / rate));
  /** A buzz with harmonics up to 5 kHz, as a string or a voice has them. */
  const buzz = (hz, t) => {
    let s = 0;
    for (let h = 1; h * hz < 5000; h++) s += Math.sin(TAU * hz * h * t) / h;
    return s;
  };
  const SCALE = [220, 247, 262, 294, 330];
  const ROOTS = [110, 87.3, 130.8, 98];
  let bars = null;

  return {
    white: (s) => make(s, gauss),
    pink(s) {
      let [a, b, c] = [0, 0, 0];
      return make(s, () => {
        const w = gauss();
        a = 0.99765 * a + 0.099 * w;
        b = 0.963 * b + 0.2965 * w;
        c = 0.57 * c + 1.0527 * w;
        return a + b + c + 0.1848 * w;
      });
    },
    /** Traffic or a ventilation shaft: nearly everything is below 250 Hz. */
    rumble(s) {
      let y = 0;
      return make(s, () => (y = 0.985 * y + gauss()));
    },
    fan(s) {
      let y = 0;
      return make(s, (t) => (y = 0.9 * y + gauss()) + 3 * Math.sin(TAU * 120 * t) + 2 * Math.sin(TAU * 240 * t));
    },
    /** Four syllables a second, with half a second of pause after every seven. */
    speech: (s) =>
      make(s, (t) => {
        const inPhrase = t % 2.2;
        const inSyllable = (inPhrase * 4) % 1;
        if (inPhrase > 1.7 || inSyllable > 0.75) return 0;
        return buzz(140, t + 0.0004 * Math.sin(5 * t)) * Math.sin((Math.PI * inSyllable) / 0.75);
      }),
    /** One note with vibrato. */
    note: (s) => make(s, (t) => buzz(220, t + 0.0004 * Math.sin(34 * t))),
    /** A new note every 0.6 s, without a gap. */
    singing: (s) => make(s, (t) => buzz(SCALE[Math.floor(t / 0.6) % 5], t)),
    /** Drums, bass and chords at 120 beats a minute, without a silent moment: the same four bars again and again. */
    song(s) {
      bars ??= make(8, (t) => {
        const beat = (t * 2) % 1;
        const half = (t * 4) % 1;
        const root = ROOTS[Math.floor(t / 2)];
        const drum = 1.2 * Math.sin(TAU * (50 * beat + 6 * (1 - Math.exp(-18 * beat)))) * Math.exp(-9 * beat);
        const hat = 0.25 * gauss() * Math.exp(-25 * half);
        const bass = 0.5 * buzz(root, t) * (0.6 + 0.4 * Math.exp(-6 * half));
        return drum + hat + bass + 0.25 * (buzz(2 * root, t) + buzz(2.52 * root, t) + buzz(3 * root, t));
      });
      return Float64Array.from({ length: Math.round(rate * s) }, (_, i) => bars[i % bars.length]);
    },
    /** A bass drum twice a second and a hi-hat four times, always the same. */
    beat: (s) =>
      make(s, (t) => {
        const beat = (t * 2) % 1;
        const half = (t * 4) % 1;
        return Math.sin(TAU * (50 * beat + 6 * (1 - Math.exp(-18 * beat)))) * Math.exp(-9 * beat) + 0.15 * gauss() * Math.exp(-12 * half);
      }),
    /** One clap a second. */
    claps: (s) => make(s, (t) => gauss() * Math.exp(-40 * (t % 1))),
    tone: (s, hz = 1000) => make(s, (t) => Math.sin(TAU * hz * t)),
  };
}

/** The samples made louder or softer, so that their mean level is `db` dBFS. */
export function atLevel(samples, db) {
  const mean = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
  return samples.map((v) => (v / mean) * 10 ** (db / 20));
}

/** `leadS` seconds of background alone, then the sound over it. The background repeats when it is shorter. */
export function mix(sound, background, { rate, soundDb, backgroundDb, leadS = 3 }) {
  const lead = Math.round(leadS * rate);
  const loud = atLevel(sound, soundDb);
  const quiet = atLevel(background, backgroundDb);
  return Float32Array.from({ length: lead + loud.length }, (_, i) => quiet[i % quiet.length] + (i >= lead ? loud[i - lead] : 0));
}

/** The feature frames of the samples, as the server or the app and the page make them; `at` is each one's start in seconds. */
export function detect(samples, { sampleRate, fftSize, hopSize, soundGate }, extract = createFeatureExtractor({ sampleRate, fftSize, hopSize, soundGate })) {
  const fft = createCpuFft({ fftSize });
  const frames = [];
  for (let i = 0; i + fftSize <= samples.length; i += hopSize) frames.push(extract(fft.analyse(samples.subarray(i, i + fftSize)), i / sampleRate));
  return frames;
}

/** Which share of the frames between two moments (seconds) counts as sound: 0 to 1. */
export function share(frames, from = 0, to = Infinity) {
  const part = frames.filter((f) => f.timestamp >= from && f.timestamp < to);
  return part.filter((f) => f.soundActive).length / part.length;
}
