// One microphone for all visualizations of the Studio (specs/010-studio-library-wiki/contracts/studio-stage.md §4).
import { beforeEach, describe, expect, test, vi } from "vitest";
import { createSharedAudio, guestAudio } from "../../../studio/audio/sharedAudio.js";
import { SOUND_GATE_DB } from "../../../studio/audio/features.js";

/** A controller that keeps the context it was given, and lets the test play the browser. */
function fakeController({ ctx }) {
  const listeners = new Set();
  return {
    ctx,
    listeners,
    active: false,
    session: null,
    takeFrames: vi.fn(() => ({ frames: [{ timestamp: 1 }], demo: false })),
    endFrame: vi.fn(),
    report: vi.fn((r) => ctx.reportDetails({ title: "Microphone", stats: { bass: r?.levels?.bass ?? null } })),
    reset: vi.fn(),
    action: vi.fn(),
    setPlaying: vi.fn(),
    setSoundGate: vi.fn(),
    onSourceChange: vi.fn((fn) => (listeners.add(fn), () => listeners.delete(fn))),
    destroy: vi.fn(),
  };
}
const fakeCtx = () => ({ reportDetails: vi.fn(), reportNotice: vi.fn(), showMessage: vi.fn(), clearMessage: vi.fn(), requestPlay: vi.fn() });

let made;
let shared;
beforeEach(() => {
  made = [];
  shared = createSharedAudio({
    createController: (o) => {
      made.push(fakeController(o));
      return made.at(-1);
    },
  });
});

test("there is one controller for three visualizations in a row, made when the first one comes", () => {
  expect(made).toHaveLength(0);
  expect(shared.active).toBe(false);
  for (let i = 0; i < 3; i++) {
    const audio = shared.attach(fakeCtx());
    audio.action("mic");
    audio.destroy();
  }
  expect(made).toHaveLength(1);
  expect(made[0].action).toHaveBeenCalledTimes(3);
  expect(made[0].destroy).not.toHaveBeenCalled();
});

test("frames, levels and the visitor's wishes go through to it", () => {
  const audio = shared.attach(fakeCtx());
  const [controller] = made;
  expect(audio.takeFrames({ demo: true }, 5).frames).toEqual([{ timestamp: 1 }]);
  expect(controller.takeFrames).toHaveBeenCalledWith({ demo: true }, 5);
  audio.endFrame();
  audio.report({ levels: { bass: 0.5 } });
  audio.reset();
  audio.setPlaying(false);
  audio.setSoundGate(-60);
  expect(controller.endFrame).toHaveBeenCalledTimes(1);
  expect(controller.report).toHaveBeenLastCalledWith({ levels: { bass: 0.5 } });
  expect(controller.reset).toHaveBeenCalledTimes(1);
  expect(controller.setPlaying).toHaveBeenLastCalledWith(false);
  expect(controller.setSoundGate).toHaveBeenLastCalledWith(-60);
  controller.active = true;
  controller.session = { id: 1 };
  expect([audio.active, audio.session, shared.active]).toEqual([true, { id: 1 }, true]);
});

describe("changing", () => {
  test("panels, notices, messages and the wish to play reach only the one that came last", () => {
    const [a, b] = [fakeCtx(), fakeCtx()];
    shared.attach(a);
    shared.attach(b);
    for (const fn of Object.values(a)) fn.mockClear();
    const { ctx } = made[0];
    ctx.reportDetails({ title: "x" }, "controls");
    ctx.reportNotice("skipped");
    ctx.showMessage({ text: "Allow it" });
    ctx.clearMessage();
    ctx.requestPlay();
    for (const [name, fn] of Object.entries(a)) expect(fn, name).not.toHaveBeenCalled();
    expect(b.reportDetails).toHaveBeenLastCalledWith({ title: "x" }, "controls");
    expect(b.reportNotice).toHaveBeenCalledWith("skipped");
    expect(b.showMessage).toHaveBeenCalledWith({ text: "Allow it" });
    expect(b.clearMessage).toHaveBeenCalledTimes(1);
    expect(b.requestPlay).toHaveBeenCalledTimes(1);
  });

  test("the next one sees the panels at once, and a message that is still open", () => {
    shared.attach(fakeCtx());
    made[0].ctx.showMessage({ text: "The microphone is blocked." });
    const next = fakeCtx();
    shared.attach(next);
    expect(next.reportDetails).toHaveBeenCalled();
    expect(next.showMessage).toHaveBeenCalledWith({ text: "The microphone is blocked." });
    made[0].ctx.clearMessage();
    const last = fakeCtx();
    shared.attach(last);
    expect(last.showMessage).not.toHaveBeenCalled();
  });

  test("the softest sound that counts goes back to the usual one", () => {
    const a = shared.attach(fakeCtx());
    a.setSoundGate(-70);
    shared.attach(fakeCtx());
    expect(made[0].setSoundGate).toHaveBeenLastCalledWith(SOUND_GATE_DB);
  });

  test.each(["by the next one", "by its own destroy()"])("one that was replaced %s has no say any more", (how) => {
    const audio = shared.attach(fakeCtx());
    const heard = vi.fn();
    audio.onSourceChange(heard);
    if (how === "by the next one") shared.attach(fakeCtx());
    else audio.destroy();
    const [c] = made;
    for (const fn of [c.action, c.setPlaying, c.setSoundGate, c.report, c.reset, c.endFrame, c.takeFrames]) fn.mockClear();
    expect(audio.takeFrames({}, 0)).toEqual({ frames: [], demo: false });
    audio.action("stop");
    audio.setPlaying(false);
    audio.setSoundGate(-20);
    audio.report({ levels: {} });
    audio.reset();
    audio.endFrame();
    for (const fn of [c.action, c.setPlaying, c.setSoundGate, c.report, c.reset, c.endFrame, c.takeFrames]) expect(fn).not.toHaveBeenCalled();
    for (const fn of c.listeners) fn();
    expect(heard).not.toHaveBeenCalled();
  });

  test("a late destroy() of the one before does not take the sound from the present one", () => {
    const a = shared.attach(fakeCtx());
    const ctx = fakeCtx();
    const b = shared.attach(ctx);
    a.destroy();
    b.action("mic");
    expect(made[0].action).toHaveBeenCalledWith("mic");
    made[0].ctx.requestPlay();
    expect(ctx.requestPlay).toHaveBeenCalledTimes(1);
  });
});

test("nobody attached: what the controller says goes nowhere, and breaks nothing", () => {
  shared.attach(fakeCtx()).destroy();
  const { ctx } = made[0];
  expect(() => {
    ctx.reportDetails({});
    ctx.reportNotice("x");
    ctx.showMessage({ text: "x" });
    ctx.clearMessage();
    ctx.requestPlay();
  }).not.toThrow();
});

test("destroy() ends the session once; the next visit gets a new controller", () => {
  const audio = shared.attach(fakeCtx());
  shared.destroy();
  shared.destroy();
  expect(made[0].destroy).toHaveBeenCalledTimes(1);
  expect(audio.takeFrames({}, 0).frames).toEqual([]);
  shared.attach(fakeCtx()).action("mic");
  expect(made).toHaveLength(2);
  expect(made[1].action).toHaveBeenCalledWith("mic");
});

describe("a guest inside Random", () => {
  test("hears what Random heard, may start the microphone, and has no say over playing, the gate and the session", () => {
    const controller = fakeController({ ctx: fakeCtx() });
    const batch = { frames: [{ timestamp: 3 }], demo: false };
    let speaks = true;
    const guest = guestAudio(controller, { takeFrames: () => batch, speaks: () => speaks });
    expect(guest.takeFrames()).toBe(batch);
    guest.action("mic");
    expect(controller.action).toHaveBeenCalledWith("mic");
    guest.report({ levels: { bass: 1 } });
    speaks = false;
    guest.report({ levels: { bass: 2 } });
    expect(controller.report.mock.calls).toEqual([[{ levels: { bass: 1 } }]]);
    guest.setPlaying(false);
    guest.endFrame();
    guest.reset();
    guest.destroy();
    expect(guest.setSoundGate).toBeUndefined();
    for (const name of ["setPlaying", "endFrame", "reset", "destroy", "takeFrames"]) expect(controller[name], name).not.toHaveBeenCalled();
    controller.active = true;
    controller.session = { id: 7 };
    expect([guest.active, guest.session]).toEqual([true, { id: 7 }]);
    const off = guest.onSourceChange(() => {});
    expect(controller.listeners.size).toBe(1);
    off();
    expect(controller.listeners.size).toBe(0);
  });
});
