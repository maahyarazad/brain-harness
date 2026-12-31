// The browser analysis reproduces fft.c exactly at its default sizes, 1024 and 512 (specs/006-sync-audio-visual/
// contracts/audio-analysis.md § config.js, research R19). The studio does not run it: the microphone goes to the
// server, whose sizes are in server/media.config.jsonc and reach the client in the /fft handshake. It is kept with its
// tests as an independent check of fft.c.
export const ANALYSIS = Object.freeze({
  sampleRate: 44100,
  fftSize: 1024,
  hopSize: 512,
  bins: 513,
  window: "hann-symmetric", // 0.5·(1 − cos(2πi/(N−1)))
  magnitude: "raw", // sqrt(re² + im²), not normalized: a full-scale sine at a bin centre reads (N − 1)/4 = 255.75
});
