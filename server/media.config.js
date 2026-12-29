// Every audio-processing setting of this server, in one place: the audio it accepts on /fft, the FFT (fft.c),
// ffmpeg, and the limits. Change a value here and restart the server.
//
// - The values marked "env" can also be set in server/.env, which wins over this file.
// - src/audio/config.js reads this file, applies .env and checks the values.
// - On connecting, the server tells the browser the sample rate and the FFT sizes, so the web client follows them.
// - No video is processed here: "Record video" runs in the browser (web-client/src/studio/core/videoRecorder.js).
//
// Keep this file free of npm packages: .github/workflows/deploy-fft.yml loads it without installing any.

export const mediaConfig = {
  /** The audio a client sends to /fft?format=pcm: raw samples with no header, little-endian. */
  input: {
    // Hz. env: SAMPLE_RATE (8000 to 192000). The server does not resample; the web client does. Half this, 11,025 Hz,
    // is the highest sound analysed: plenty for a voice.
    sampleRate: 22050,
    channels: 1, // fft.c reads mono
    sampleFormat: "f32le", // 32-bit float, little-endian: what fft.c reads (ffmpeg's name for it)
    bytesPerSample: 4,
  },

  /**
   * The FFT. The server starts the compiled fft.c as `fft <size> <hop>`, so changing them here is enough.
   * Rules: size is a power of two, and hop is half of it (the web client's timing relies on that).
   * The voice detection is tuned for about 43 Hz per value and 86 spectra a second. To keep both, change sampleRate,
   * size and hop by the same factor: 44100/1024/512 is the earlier setting, with twice the data.
   */
  fft: {
    size: 512, // samples per window: 23.2 ms. Each spectrum has size / 2 + 1 = 257 values (1,028 bytes)
    hop: 256, // new samples per spectrum: 86 spectra a second. Also the client's message size (1,024 bytes)
    window: "hann",
    magnitude: "raw", // not scaled; the web client scales it
    program: "../fft", // the compiled fft.c, relative to this file. env: FFT_BIN
  },

  /** ffmpeg, used only for /fft?format=encoded (MP3, WebM and so on). The web client sends raw PCM and does not use it. */
  ffmpeg: {
    program: "ffmpeg", // env: FFMPEG_BIN
    logLevel: "error",
    inputFlags: ["-fflags", "nobuffer"], // start decoding at once
    outputFlags: ["-flush_packets", "1"], // hand over every packet at once
    // Its output is always input.sampleRate, input.channels and input.sampleFormat above, as fft.c needs.
  },

  limits: {
    maxConnections: 16, // listeners at once; more are refused with close code 1013. env: MAX_CONNECTIONS (1 to 1000)
    idleTimeoutMs: 60000, // close after this long without audio. env: IDLE_TIMEOUT_MS (1000 to 86400000)
    maxMessageBytes: 65536, // largest message a client may send (the web client sends 1,024 bytes)
    maxBufferedBytes: 131072, // spectra waiting for a slow client (about 1.5 s); above this they are skipped
    killGraceMs: 1000, // a process still running this long after SIGTERM gets SIGKILL
  },
};
