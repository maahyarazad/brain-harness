// Raw spectra, as the server and the app send them, for tests of the voice detector's gate (specs/007 FR-026).
import { scaleFactors } from "../../studio/audio/features.js";

/** @param {{ sampleRate: number, fftSize: number }} config */
export function spectraFor({ sampleRate, fftSize }) {
  const scale = scaleFactors(fftSize);
  const at = (hz) => Math.round((hz * fftSize) / sampleRate);
  /** Equal power in these bins, `db` dBFS in total. */
  const spread = (bins, db) => {
    const raw = new Float32Array(fftSize / 2 + 1);
    for (const k of bins) raw[k] = Math.sqrt(10 ** (db / 10) / bins.length) / scale[k];
    return raw;
  };
  return {
    /** A quiet room at −70 dBFS. */
    room: () => spread(Array.from({ length: at(4000) - at(100) }, (_, i) => at(100) + i), -70),
    /** Harmonics of a voice, `db` dBFS in total. */
    voice: (db) => spread([200, 400, 600, 800, 1000, 1200].map(at), db),
  };
}
