// The browser analysis reproduces the user's fft.c exactly (specs/006-sync-audio-visual/contracts/audio-analysis.md
// § config.js, research R19). These values MUST equal N, HOP and BINS in /fft.c (and the server's FFT_SIZE, HOP_SIZE
// and SAMPLE_RATE default): features.js, the voice detector's tuning and the dataset format all assume them.
export const ANALYSIS = Object.freeze({
  sampleRate: 44100,
  fftSize: 1024,
  hopSize: 512,
  bins: 513,
  window: "hann-symmetric", // 0.5·(1 − cos(2πi/(N−1)))
  magnitude: "raw", // sqrt(re² + im²), not normalized: a full-scale sine at a bin centre reads (N − 1)/4 = 255.75
});
