// Pure parts of the audio route: re-framing, settings, origin rule (specs/006-sync-audio-visual, task T023).
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createReframer } from "../src/audio/reframer.js";
import { loadAudioConfig, DEFAULT_FFT_BIN, FFT_SIZE, HOP_SIZE, FRAME_BYTES, ffmpegArgs } from "../src/audio/config.js";
import { mediaConfig } from "../media.config.js";
import { isOriginAllowed } from "../src/audio/origin.js";

describe("createReframer", () => {
  test("chunks of any size come out as whole frames, in order, with the remainder kept", () => {
    const frames = [];
    const r = createReframer(2052, (f) => frames.push(Buffer.from(f)));
    const total = 2052 * 10 + 5;
    const data = Buffer.alloc(total);
    for (let i = 0; i < total; i++) data[i] = i % 251;
    let off = 0;
    for (const n of [1, 7, 2052, 4103, 10000]) {
      r.push(data.subarray(off, Math.min(total, off + n)));
      off += n;
    }
    r.push(data.subarray(Math.min(off, total)));
    assert.equal(frames.length, 10);
    assert.equal(r.pendingBytes, 5);
    assert.ok(Buffer.concat(frames).equals(data.subarray(0, 2052 * 10)));
  });
});

describe("loadAudioConfig", () => {
  test("defaults", () => {
    const c = loadAudioConfig({}, { corsOrigins: [] });
    assert.equal(c.fftBin, DEFAULT_FFT_BIN);
    assert.equal(c.ffmpegBin, "ffmpeg");
    assert.equal(c.sampleRate, 22050);
    assert.equal(c.maxConnections, 16);
    assert.equal(c.idleTimeoutMs, 60000);
    assert.deepEqual([c.fftSize, c.hopSize, c.bins, c.frameBytes], [512, 256, 257, 1028]);
    assert.deepEqual([FFT_SIZE, HOP_SIZE, FRAME_BYTES], [512, 256, 1028]);
  });

  test("the defaults are the values in media.config.js", () => {
    const c = loadAudioConfig({}, { corsOrigins: [] });
    const { input, fft, limits } = mediaConfig;
    assert.deepEqual(
      [c.sampleRate, c.fftSize, c.hopSize, c.window, c.magnitude, c.maxConnections, c.idleTimeoutMs, c.maxPayload, c.maxBufferedBytes, c.killGraceMs],
      [input.sampleRate, fft.size, fft.hop, fft.window, fft.magnitude, limits.maxConnections, limits.idleTimeoutMs, limits.maxMessageBytes, limits.maxBufferedBytes, limits.killGraceMs],
    );
    assert.deepEqual([c.maxPayload, c.maxBufferedBytes, c.killGraceMs], [65536, 131072, 1000]);
  });

  test("the FFT size and hop in media.config.js go to the program as its arguments", () => {
    assert.deepEqual(loadAudioConfig({}, { corsOrigins: [] }).fftArgs, [String(mediaConfig.fft.size), String(mediaConfig.fft.hop)]);
  });

  test("valid overrides, and CORS origins are allowed origins", () => {
    const c = loadAudioConfig({ FFT_BIN: "/opt/fft", FFMPEG_BIN: "/usr/bin/ffmpeg", SAMPLE_RATE: "48000", MAX_CONNECTIONS: "3", IDLE_TIMEOUT_MS: "5000" }, { corsOrigins: ["https://a.example"] });
    assert.deepEqual([c.fftBin, c.ffmpegBin, c.sampleRate, c.maxConnections, c.idleTimeoutMs], ["/opt/fft", "/usr/bin/ffmpeg", 48000, 3, 5000]);
    assert.deepEqual(c.allowedOrigins, ["https://a.example"]);
  });

  test("invalid numbers throw with a clear message", () => {
    for (const env of [{ SAMPLE_RATE: "abc" }, { SAMPLE_RATE: "100" }, { MAX_CONNECTIONS: "0" }, { MAX_CONNECTIONS: "2.5" }, { IDLE_TIMEOUT_MS: "-1" }]) {
      assert.throws(() => loadAudioConfig(env, { corsOrigins: [] }), /must be a whole number/);
    }
  });

  test("the FFT size and hop are not read from the environment", () => {
    const c = loadAudioConfig({ FFT_SIZE: "2048", HOP_SIZE: "1024" }, { corsOrigins: [] });
    assert.deepEqual([c.fftSize, c.hopSize], [512, 256]);
  });

  test("the whole ffmpeg command line", () => {
    assert.deepEqual(ffmpegArgs(44100).join(" "), "-loglevel error -fflags nobuffer -i pipe:0 -f f32le -ac 1 -ar 44100 -flush_packets 1 pipe:1");
  });

  test("ffmpeg converts any input to raw mono float32 at the sample rate", () => {
    const a = ffmpegArgs(44100);
    assert.deepEqual(a.slice(a.indexOf("-f"), a.indexOf("-f") + 2), ["-f", "f32le"]);
    assert.equal(a[a.indexOf("-ac") + 1], "1");
    assert.equal(a[a.indexOf("-ar") + 1], "44100");
    assert.equal(a[a.indexOf("-i") + 1], "pipe:0");
    assert.equal(a.at(-1), "pipe:1");
  });
});

describe("isOriginAllowed", () => {
  test("no Origin header (command-line clients) is allowed", () => {
    assert.equal(isOriginAllowed({ origin: undefined, host: "example.com" }), true);
  });
  test("the same host is allowed, with or without a port", () => {
    assert.equal(isOriginAllowed({ origin: "https://visualization-playground.space", host: "visualization-playground.space" }), true);
    assert.equal(isOriginAllowed({ origin: "http://localhost:5173", host: "localhost:5173" }), true);
    assert.equal(isOriginAllowed({ origin: "http://127.0.0.1:3000", host: "127.0.0.1:3000" }), true);
  });
  test("a listed CORS origin is allowed", () => {
    assert.equal(isOriginAllowed({ origin: "https://app.example", host: "api.example", allowed: ["https://app.example/"] }), true);
  });
  test("anything else is refused", () => {
    assert.equal(isOriginAllowed({ origin: "https://evil.example", host: "visualization-playground.space" }), false);
    assert.equal(isOriginAllowed({ origin: "not a url", host: "x" }), false);
    assert.equal(isOriginAllowed({ origin: "https://visualization-playground.space.evil.example", host: "visualization-playground.space" }), false);
  });
});
