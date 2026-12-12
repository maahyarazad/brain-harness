// specs/006-sync-audio-visual/contracts/audio-client.md § syncClock.js, research R11 (task T010)
import { describe, expect, test, vi } from "vitest";
import { createSyncClock } from "../../../studio/audio/syncClock.js";

const SR = 44100;
const HOP = 512;
const HOP_S = HOP / SR;
const make = (mode, extra = {}) => createSyncClock({ mode, sampleRate: SR, fftSize: 1024, hopSize: HOP, ...extra });

/** Sends `frames` hops and lets frame f arrive `latency` s after its window's last sample was captured. */
function stream(clock, frames, latency, t0 = 10) {
  clock.start(t0);
  const metas = [];
  for (let f = 0; f < frames; f++) {
    clock.noteSent(HOP);
    metas.push(clock.nextFrame(t0 + (f + 1) * HOP_S + latency));
  }
  return metas;
}

describe("timestamps and capture times", () => {
  test("frame f is centred on sample f·hop: timestamp f·512/44100, the first is 0", () => {
    const c = make("file");
    const m = stream(c, 4, 0);
    expect(m.map((x) => x.index)).toEqual([0, 1, 2, 3]);
    m.forEach((x, f) => expect(x.timestamp).toBeCloseTo((f * HOP) / SR, 12));
    expect(m[2].centreTime).toBeCloseTo(10 + 2 * HOP_S, 12);
    expect(m[2].windowEndTime).toBeCloseTo(10 + 3 * HOP_S, 12);
  });

  test("a time offset continues the timeline on a new connection", () => {
    const c = make("file", { timeOffset: 12.5 });
    expect(stream(c, 1, 0)[0].timestamp).toBeCloseTo(12.5, 12);
  });

  test("a new anchor after a pause maps later samples to the resumed capture time", () => {
    const c = make("file");
    c.start(10);
    c.noteSent(HOP * 4);
    c.anchor(50); // resumed 40 s later
    expect(c.captureTime(HOP * 4)).toBeCloseTo(50, 12);
    expect(c.captureTime(HOP * 2)).toBeCloseTo(10 + 2 * HOP_S, 12);
  });
});

describe("file mode: due times and the sync delay", () => {
  test("D starts at 0.12 s by default: the analysis is in the browser, with no network round trip (2026-12-12)", () => {
    const c = make("file");
    const [m] = stream(c, 1, 0);
    expect(c.delay).toBe(0.12);
    expect(m.dueTime).toBeCloseTo(m.centreTime + 0.12, 12);
    expect(m.late).toBe(false);
  });

  test("with no latency and D = 0.25 s, a frame is due at its centre time plus 0.25 s", () => {
    const c = make("file", { initialDelay: 0.25 });
    const [m] = stream(c, 1, 0);
    expect(c.delay).toBe(0.25);
    expect(m.dueTime).toBeCloseTo(m.centreTime + 0.25, 12);
    expect(m.late).toBe(false);
  });

  test("takeDue releases frames in order once their due time has passed", () => {
    const c = make("file");
    const metas = stream(c, 5, 0.05);
    const queue = metas.map((meta) => ({ meta }));
    expect(c.takeDue(metas[0].dueTime - 0.001, queue)).toEqual([]);
    expect(c.takeDue(metas[2].dueTime, queue).map((x) => x.meta.index)).toEqual([0, 1, 2]);
    expect(queue.map((x) => x.meta.index)).toEqual([3, 4]);
  });

  test("a late frame is due at once and counted as late", () => {
    const c = make("file");
    c.start(0);
    c.noteSent(HOP);
    const m = c.nextFrame(5);
    expect(m.late).toBe(true);
    const q = [{ meta: m }];
    expect(c.takeDue(5, q)).toHaveLength(1);
  });

  test("D rises once by p95(lateness) + 50 ms under a constant extra 200 ms of latency, then stays", () => {
    const onDelayChange = vi.fn();
    const c = make("file", { onDelayChange, initialDelay: 0.25 });
    // Arrival 0.45 s after the window end: lateness = 0.45 + 11.6 ms (half a window) − 0.25 ≈ 0.212 s.
    stream(c, 200, 0.45);
    expect(onDelayChange).toHaveBeenCalledTimes(1);
    expect(c.delay).toBeCloseTo(0.25 + 0.45 + HOP_S - 0.25 + 0.05, 6);
    expect(c.delay).toBeLessThanOrEqual(1);
  });

  test("D never falls and is capped at 1 s", () => {
    const c = make("file");
    stream(c, 120, 3); // hopelessly late
    expect(c.delay).toBe(1);
    const before = c.delay;
    for (let f = 0; f < 100; f++) {
      c.noteSent(HOP);
      c.nextFrame(c.captureTime(c.clientSamples));
    }
    expect(c.delay).toBe(before);
  });
});

describe("drops", () => {
  test("a local drop shifts later timestamps by exactly the dropped time", () => {
    const c = make("file");
    c.start(0);
    c.noteSent(HOP);
    expect(c.nextFrame(1).timestamp).toBeCloseTo(0, 12);
    c.noteSent(HOP); // this chunk is dropped before sending
    c.noteDropped({ samples: HOP });
    c.noteSent(HOP);
    // The server's frame 1 is centred on its sample 512, which is client sample 1024.
    expect(c.nextFrame(1).timestamp).toBeCloseTo((2 * HOP) / SR, 12);
  });

  test("skipped output frames advance the frame index", () => {
    const c = make("file");
    c.start(0);
    c.noteDropped({ frames: 37 });
    expect(c.nextFrame(1).index).toBe(37);
  });

  test("frames the analyser drops (its safety valve) shift later timestamps by one hop each", () => {
    const c = make("mic");
    c.start(0);
    c.noteSent(HOP * 6);
    expect(c.nextFrame(1).timestamp).toBeCloseTo(0, 12);
    c.noteDropped({ frames: 3 });
    const m = c.nextFrame(1);
    expect(m.index).toBe(4);
    expect(m.timestamp).toBeCloseTo((4 * HOP) / SR, 12);
  });

  test("a server-reported input drop applies from the next frame on", () => {
    const c = make("file");
    c.start(0);
    c.noteSent(HOP * 4);
    c.nextFrame(1);
    c.noteDropped({ samples: 1024, where: "server" });
    expect(c.nextFrame(1).timestamp).toBeCloseTo((HOP + 1024) / SR, 12);
  });
});

describe("microphone mode", () => {
  test("frames are due on arrival and there is no delay", () => {
    const c = make("mic");
    const [m] = stream(c, 1, 0.08);
    expect(c.delay).toBe(0);
    expect(m.dueTime).toBe(m.arrival);
  });

  test("latency is the median time from the window's last sample to arrival", () => {
    const c = make("mic");
    stream(c, 40, 0.12);
    expect(c.latencyMs).toBeCloseTo(120, 6);
  });
});

describe("catch-up", () => {
  test("frames more than 0.5 s overdue collapse to the newest of them", () => {
    const c = make("mic");
    const metas = stream(c, 10, 0);
    const queue = metas.map((meta) => ({ meta }));
    const now = metas[9].arrival + 0.4; // frames 0-? are > 0.5 s overdue? no: all within 0.4 + 9 hops
    expect(c.takeDue(now, queue)).toHaveLength(10);

    const c2 = make("mic");
    const m2 = stream(c2, 100, 0); // 100 hops ≈ 1.16 s of frames
    const q2 = m2.map((meta) => ({ meta }));
    const later = m2[99].arrival + 0.1;
    const got = c2.takeDue(later, q2);
    const overdue = m2.filter((m) => later - m.arrival > 0.5);
    expect(overdue.length).toBeGreaterThan(1);
    expect(got.map((x) => x.meta.index)[0]).toBe(overdue.at(-1).index);
    expect(got).toHaveLength(100 - overdue.length + 1);
    expect(q2).toHaveLength(0);
  });
});

describe("latency is measured on the capture clock", () => {
  test("with a 40 ms output latency the heard time is behind, but the latency stays positive and correct", () => {
    const c = make("mic");
    c.start(10);
    for (let f = 0; f < 40; f++) {
      c.noteSent(HOP);
      const renderNow = 10 + (f + 1) * HOP_S + 0.03; // the response came 30 ms after the window's last sample
      c.nextFrame(renderNow - 0.04, renderNow); // heard time = render time − 40 ms output latency
    }
    expect(c.latencyMs).toBeCloseTo(30, 6);
  });
});

