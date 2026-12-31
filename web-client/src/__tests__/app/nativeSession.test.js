// specs/008-csharp-maui/contracts/app-bridge.md § Listening and data-model.md § 5 (T060).
import { beforeEach, describe, expect, test, vi } from "vitest";
import { example } from "./fakeApp.js";
import { audioSupported, createAudioSession, decodeFloats } from "../../app/nativeSession.js";
import { createAudioController } from "../../studio/audio/audioController.js";
import { spectraFor } from "../helpers/softVoice.js";

vi.mock("../../studio/audio/audioSession.js", () => import("../../app/nativeSession.js"));
vi.mock("../../studio/core/wording.js", () => import("../../app/wording.js"));

const CONFIG = { sampleRate: 22050, fftSize: 512, hopSize: 256, bins: 257 };
const HOP_MS = (256 / 22050) * 1000;

/** The app's side, with a clock that is moved by hand. */
function fakeApp() {
  const listeners = {};
  const app = {
    time: 1_000_000,
    sent: [],
    count: 0,
    say(message) {
      [...(listeners[message.t] ?? [])].forEach((fn) => fn(message));
    },
    get session() {
      return app.sent.findLast((m) => m.t === "mic.start")?.session;
    },
    state: (state, more = {}) => app.say({ t: "mic.state", session: app.session, state, ...(state === "on" ? { config: CONFIG } : {}), ...more }),
    /** `count` spectra from number `first`, the last one ending `age` ms ago */
    spectra(first, count = 1, { age = 5, hops = first + count, session = app.session, value = 0, floats = new Float32Array(count * 257).fill(value) } = {}) {
      const data = Buffer.from(floats.buffer).toString("base64url");
      app.say({ t: "mic.spectra", session, first, count, hops, at: app.time - age, data });
    },
  };
  app.deps = {
    send: (m) => {
      app.sent.push(m);
      return true;
    },
    on: (t, fn) => {
      (listeners[t] ??= new Set()).add(fn);
      return () => listeners[t].delete(fn);
    },
    now: () => app.time,
  };
  return app;
}

let app;
let states;
let drops;
let session;
beforeEach(() => {
  app = fakeApp();
  states = [];
  drops = [];
  session = createAudioSession({ kind: "mic", deps: app.deps, onState: (s, info) => states.push(info.error ? `${s}:${info.error.code}` : s), onDrop: (d) => drops.push(d) });
});
const kinds = () => app.sent.map((m) => m.t);

test("the example's spectra are read as the numbers they were", () => {
  const message = example("fromApp", { t: "mic.spectra" });
  expect([...decodeFloats(message.data)]).toEqual([0, 1, 2, 3, 4, -5.5]);
});

test("a voice at −50 dBFS counts only with a lower gate, which may change while it listens (specs/007 FR-026)", async () => {
  const { room, voice } = spectraFor(CONFIG);
  let gate = -45;
  const listening = createAudioSession({ deps: app.deps, voiceGate: () => gate });
  await listening.start();
  app.state("on");
  let number = 0;
  const hear = (floats, times) => {
    for (let i = 0; i < times; i++) app.spectra(number++, 1, { floats });
    return listening.takeDue().at(-1).voiceActive;
  };
  expect(hear(room(), 30)).toBe(false);
  expect(hear(voice(-50), 10)).toBe(false);
  gate = -55;
  expect(hear(voice(-50), 10)).toBe(true);
  listening.stop();
});

test("start, listen, pause, go on, stop", async () => {
  expect(session.state).toBe("idle");
  await session.start();
  expect(states).toEqual(["preparing"]);
  app.state("on");
  app.spectra(0, 2);
  expect(session.takeDue()).toHaveLength(2);
  expect(session.takeDue()).toHaveLength(0);
  session.pause();
  expect(session.state).toBe("paused");
  app.state("paused", { why: "asked" });
  app.state("on"); // late: the person has paused meanwhile
  expect(session.state).toBe("paused");
  await session.play();
  app.state("on");
  app.spectra(2);
  const frames = session.takeDue();
  expect(frames[0].timestamp).toBeCloseTo((2 * 256) / 22050, 9); // numbers and time go on
  session.stop();
  session.stop();
  expect(states).toEqual(["preparing", "playing", "paused", "preparing", "playing", "stopped"]);
  expect(kinds()).toEqual(["mic.start", "mic.pause", "mic.resume", "mic.stop"]);
  expect(new Set(app.sent.map((m) => m.session)).size).toBe(1);
  app.spectra(3);
  expect(session.takeDue()).toEqual([]);
  expect(session.store.size()).toBe(3); // kept for Download data
});

test("a hidden app pauses and goes on by itself, also before the first sound", async () => {
  await session.start();
  app.state("paused", { why: "hidden" });
  app.state("on");
  app.state("paused", { why: "hidden" });
  await session.play(); // the person never paused: nothing to ask
  app.state("on");
  expect(states).toEqual(["preparing", "paused", "playing", "paused", "playing"]);
  expect(kinds()).toEqual(["mic.start"]);
});

test("paused by the person while the app is hidden", async () => {
  await session.start();
  app.state("on");
  app.state("paused", { why: "hidden" });
  session.pause();
  app.state("on");
  expect(session.state).toBe("paused");
  expect(kinds()).toEqual(["mic.start", "mic.pause"]);
});

test.each(["mic-denied", "mic-missing", "busy", "lost", "unreachable"])("%s, and Try again", async (code) => {
  await session.start();
  app.state("on");
  app.spectra(0, 4);
  app.state("failed", { code });
  expect(states.at(-1)).toBe(`failed:${code}`);
  const old = app.session;
  await session.retry();
  expect(app.session).toBeGreaterThan(old);
  app.spectra(4, 1, { session: old }); // of the session that ended
  app.state("on");
  expect(session.info.error).toBeUndefined();
  app.spectra(0);
  expect(session.takeDue()[0].timestamp).toBeCloseTo((4 * 256) / 22050, 9); // the data goes on in time
  expect(session.requests).toEqual({ sent: 5, received: 5, waiting: 0, dropped: 0 });
});

test("an unknown code reads as unreachable, and no app at all does too", async () => {
  await session.start();
  app.state("failed", { code: "???" });
  expect(states.at(-1)).toBe("failed:unreachable");
  const alone = createAudioSession({ deps: { ...app.deps, send: () => false } });
  await alone.start();
  expect(alone.info.error.code).toBe("unreachable");
});

test("a gap counts as dropped and is reported; repeated and broken messages are ignored", async () => {
  await session.start();
  app.state("on");
  app.spectra(0, 2);
  app.spectra(5, 1, { hops: 9 });
  expect(drops).toEqual([{ type: "drop", where: "output", frames: 3 }]);
  expect(session.requests).toEqual({ sent: 9, received: 3, waiting: 3, dropped: 3 });
  app.spectra(5);
  app.spectra(4, 3); // 4 and 5 are known, 6 is new
  app.say({ t: "mic.spectra", session: app.session, first: 7, count: 2, hops: 9, at: app.time, data: "AAAA" });
  expect(session.framesReceived).toBe(4);
  const times = session.takeDue().map((f) => Math.round((f.timestamp * 22050) / 256));
  expect(times).toEqual([0, 1, 5, 6]);
});

test("of spectra more than half a second late only the newest is shown", async () => {
  await session.start();
  app.state("on");
  app.spectra(0, 60, { age: 0 }); // the first of them ended 685 ms ago
  const shown = session.takeDue();
  expect(shown).toHaveLength(45); // 44 in time and one late
  app.spectra(60, 20, { age: 2000 });
  const late = session.takeDue();
  expect(late).toHaveLength(1);
  expect(late[0].timestamp).toBeCloseTo((79 * 256) / 22050, 9);
  expect(session.store.size()).toBe(80);
});

test("86 a second, and the latency is the time since the sound ended", async () => {
  await session.start();
  app.state("on");
  for (let i = 0; i < 200; i++) {
    app.time += HOP_MS;
    app.spectra(i, 1, { age: 20 + (i % 3) });
  }
  expect(session.latencyMs).toBeCloseTo(21, 5);
  expect(session.framesPerSecond).toBeGreaterThanOrEqual(86);
  expect(session.framesPerSecond).toBeLessThanOrEqual(87);
  app.time += 2000;
  expect(session.framesPerSecond).toBe(0);
  expect(session.takeDue()).toHaveLength(1);
});

describe("under the website's audioController.js", () => {
  const ctx = () => Object.fromEntries(["reportDetails", "showMessage", "clearMessage", "requestPlay", "reportNotice"].map((k) => [k, vi.fn()]));

  test("it listens, shows the numbers, tells what went wrong, and tries again", async () => {
    const c = ctx();
    const controller = createAudioController({ ctx: c, deps: app.deps });
    expect(controller.supported).toBe(audioSupported(app.deps));
    controller.action("mic");
    app.state("on");
    app.spectra(0, 3);
    expect(controller.takeFrames().frames).toHaveLength(3);
    controller.report({ levels: { bass: 0.5, mid: 0, treble: 0 } });
    const connection = c.reportDetails.mock.calls.map(([d]) => d).filter((d) => d.title === "FFTW on this device").at(-1);
    expect(connection.note).toBe("Sound analysed by the app, and the spectra the picture received.");
    expect(connection.stats).toMatchObject({ connection: "open", requestsSent: 3, responsesReceived: 3, waiting: 0, dropped: 0 });

    controller.setPlaying(false);
    controller.setPlaying(true);
    expect(kinds()).toEqual(["mic.start", "mic.pause", "mic.resume"]);

    app.state("failed", { code: "busy" });
    const message = c.showMessage.mock.calls.at(-1)[0];
    expect(message).toMatchObject({ text: "Another program is using the microphone. Close it, then try again.", actionLabel: "Try again" });
    message.onAction();
    app.state("on");
    expect(controller.session.state).toBe("playing");
    controller.action("stop");
    expect(kinds().at(-1)).toBe("mic.stop");
    controller.destroy();
  });
});
