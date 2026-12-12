// Cuts the 44.1 kHz stream into fft.c's analysis windows (specs/006-sync-audio-visual/contracts/audio-analysis.md
// § framer.js): 1024 samples every 512, the buffer starting as zeros, so window f covers stream samples
// [f·512 − 512, f·512 + 512) and its centre is sample f·512, exactly as in fft.c. Pure: no clock, no DOM.

/**
 * @param {{ fftSize: number, hopSize: number }} sizes
 * @returns {{ push(samples: Float32Array): { index: number, endSample: number, samples: Float32Array }[],
 *             reset(): void, dropPartial(): void }}
 */
export function createFramer({ fftSize, hopSize }) {
  if (!(hopSize > 0) || fftSize < hopSize) throw new Error("need fftSize ≥ hopSize > 0");
  const buffer = new Float32Array(fftSize); // the newest fftSize samples, oldest first; zeros at the start
  const hop = new Float32Array(hopSize); // the hop being filled
  let fill = 0;
  let index = 0;

  function push(samples) {
    const windows = [];
    let i = 0;
    while (i < samples.length) {
      const take = Math.min(hopSize - fill, samples.length - i);
      hop.set(samples.subarray(i, i + take), fill);
      fill += take;
      i += take;
      if (fill === hopSize) {
        buffer.copyWithin(0, hopSize); // drop the oldest hop
        buffer.set(hop, fftSize - hopSize);
        fill = 0;
        windows.push({ index, endSample: (index + 1) * hopSize, samples: buffer.slice() });
        index++;
      }
    }
    return windows;
  }

  return {
    push,
    /** Back to zeros and window 0 (a new stream). */
    reset() {
      buffer.fill(0);
      fill = 0;
      index = 0;
    },
    /**
     * Forgets the samples of an unfinished hop, keeping the last full hop: used when the capture resumes after a
     * pause, so no window mixes audio from before the pause into the first hop after it (the clock is re-anchored
     * at the next hop).
     */
    dropPartial() {
      fill = 0;
    },
  };
}
