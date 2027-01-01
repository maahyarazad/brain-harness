// The Studio's viewer changes its visualization in place (specs/010-studio-library-wiki/contracts/studio-stage.md §2): full
// screen and the microphone go on, and the old picture stays until the new one is ready.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import Viewer from "../../studio/components/Viewer.jsx";
import { installCanvasStub } from "./canvasStub.js";
import { stubReducedMotion } from "./browserStubs.js";
import { makeStub } from "./helpers/stubModule.js";

installCanvasStub();
beforeEach(() => {
  localStorage.clear();
  stubReducedMotion(false);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A stub with an id and a name of its own, whose loading the test can hold back. */
function visual(id, { hold = false, fail = null, ...options } = {}) {
  const stub = makeStub({ path: "gpu", ...options, module: { id, name: id.toUpperCase(), ...options.module } });
  let release;
  const gate = hold ? new Promise((r) => (release = r)) : Promise.resolve();
  const load = vi.fn(async () => {
    await gate;
    if (fail) throw new Error(fail);
    return { default: stub.module };
  });
  return { ...stub, entry: { ...stub.entry, id, name: id.toUpperCase(), load }, release: () => act(async () => release()) };
}

async function mount(first, props = {}) {
  const all = { active: true, motionPref: "off", backTo: "Studio", onBack() {}, ...props };
  const at = (stub, more) => <Viewer entry={stub.entry} openKey={stub.entry.id} {...all} {...more} />;
  const view = render(at(first));
  await waitFor(() => expect(first.calls.created).toHaveLength(1));
  return {
    ...view,
    change: (stub, more) => view.rerender(at(stub, more)),
    wrap: () => view.container.querySelector(".canvas-wrap"),
    canvas: () => view.container.querySelector("canvas.viz-canvas"),
  };
}
const started = (stub, times = 1) => waitFor(() => expect(stub.calls.created).toHaveLength(times));
const title = () => screen.getByRole("heading", { level: 2 }).textContent;

test("the same place, a new canvas, and the old instance ended once", async () => {
  const [a, b] = [visual("a"), visual("b")];
  const s = await mount(a);
  const [wrap, canvas] = [s.wrap(), s.canvas()];
  s.change(b);
  await started(b);
  expect(s.wrap()).toBe(wrap);
  expect(s.canvas()).not.toBe(canvas);
  expect(b.calls.created[0].canvas).toBe(s.canvas());
  expect(a.calls.destroyed).toBe(1);
  expect(a.calls.created).toHaveLength(1);
  expect(title()).toBe("B");
  s.unmount();
  expect([a.calls.destroyed, b.calls.destroyed]).toEqual([1, 1]);
});

test("the old picture goes on until the new one has loaded and prepared itself", async () => {
  let prepared;
  const prepare = vi.fn(() => new Promise((r) => (prepared = r)));
  const [a, b] = [visual("a"), visual("b", { hold: true, module: { prepare } })];
  const s = await mount(a);
  s.change(b);
  await act(async () => {});
  expect(title()).toBe("A");
  expect(a.calls.destroyed).toBe(0);
  await b.release();
  expect(prepare).toHaveBeenCalledWith(expect.objectContaining({ values: expect.objectContaining({ n: 5 }) }), { listening: false });
  expect(a.calls.destroyed).toBe(0);
  await act(async () => prepared());
  await started(b);
  expect(a.calls.destroyed).toBe(1);
});

test("a second change before the first has finished wins", async () => {
  const [a, b, c] = [visual("a"), visual("b", { hold: true }), visual("c")];
  const s = await mount(a);
  s.change(b);
  s.change(c);
  await started(c);
  await b.release();
  expect(b.calls.created).toHaveLength(0);
  expect(title()).toBe("C");
  expect(a.calls.destroyed).toBe(1);
  expect(c.calls.destroyed).toBe(0);
});

test("one that cannot load leaves the old one, and says so", async () => {
  const [a, bad] = [visual("a"), visual("bad", { fail: "no network" })];
  const s = await mount(a);
  s.change(bad);
  expect(await screen.findByText(/BAD couldn't load: no network/)).toBeInTheDocument();
  expect(title()).toBe("A");
  expect(a.calls.destroyed).toBe(0);
  const c = visual("c");
  s.change(c);
  await started(c);
  expect(screen.queryByText(/couldn't load/)).toBeNull();
});

test("the first one that cannot load shows the page for that, as before", async () => {
  const bad = visual("bad", { fail: "no network" });
  render(<Viewer entry={bad.entry} openKey="bad" inPlace active motionPref="off" backTo="Studio" onBack={() => {}} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("couldn't load: no network");
});

test("without a page to go back to, the error offers to try again; opening another one goes on without that", async () => {
  const [bad, b] = [visual("bad", { fail: "no network" }), visual("b")];
  const at = (stub) => <Viewer entry={stub.entry} openKey={stub.entry.id} active motionPref="off" pictures={[bad.entry, b.entry]} onPick={() => {}} />;
  const view = render(at(bad));
  expect(await screen.findByRole("alert")).toHaveTextContent("no network");
  expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  view.rerender(at(b));
  await started(b);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(b.calls.created[0].canvas).toBe(view.container.querySelector("canvas.viz-canvas"));
  expect(title()).toBe("B");
});

test("notice, message, readouts, speed and the restart flag are as in a new viewer", async () => {
  let ctx;
  const a = visual("a", { onCreate: (rec) => (ctx = rec.ctx) });
  const b = visual("b");
  const s = await mount(a);
  act(() => {
    ctx.reportNotice("Lowered quality.");
    ctx.showMessage({ text: "Something over the picture" });
    ctx.reportStats({ turns: 3 });
  });
  fireEvent.change(screen.getByRole("combobox", { name: /speed/i }), { target: { value: "2" } });
  act(() => ctx.requestRestart({ forceProcessor: true }));
  await started(a, 2);
  expect(a.calls.created[1].ctx.gpuForced).toBe("off");
  s.change(b);
  await started(b);
  expect(screen.queryByText("Lowered quality.")).toBeNull();
  expect(screen.queryByText("Something over the picture")).toBeNull();
  expect(screen.queryByText("3")).toBeNull();
  expect(screen.getByRole("combobox", { name: /speed/i }).value).toBe("1");
  expect(b.calls.created[0].ctx.gpuForced).toBe("auto");
});

describe("playing or paused stays as it was", () => {
  test("paused by the visitor", async () => {
    const [a, b] = [visual("a"), visual("b")];
    const s = await mount(a);
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    s.change(b);
    await started(b);
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
    expect(b.calls.steps).toBe(0);
  });

  test("started by the visitor, although motion is reduced", async () => {
    const [a, b] = [visual("a"), visual("b")];
    const s = await mount(a, { motionPref: "on" });
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    s.change(b);
    await started(b);
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
  });
});

describe("the keyboard focus", () => {
  test("goes to the new canvas if the old one had it", async () => {
    const [a, b] = [visual("a"), visual("b")];
    const s = await mount(a);
    act(() => s.canvas().focus());
    s.change(b);
    await started(b);
    expect(document.activeElement).toBe(s.canvas());
  });

  test("and stays where it is otherwise", async () => {
    const [a, b] = [visual("a"), visual("b")];
    const s = await mount(a);
    const back = screen.getByRole("button", { name: /Studio/ });
    act(() => back.focus());
    s.change(b);
    await started(b);
    expect(document.activeElement).toBe(back);
  });

  test("a preset keeps it too", async () => {
    const a = visual("a");
    const s = await mount(a);
    act(() => s.canvas().focus());
    act(() => a.calls.created[0].ctx.requestRestart());
    await started(a, 2);
    expect(document.activeElement).toBe(s.canvas());
  });
});

test("the same visualization with other settings starts again in place, once", async () => {
  const a = visual("a");
  const s = await mount(a);
  const wrap = s.wrap();
  s.change(a, { openKey: "a:2", initialConfig: { vizId: "a", values: { n: 9 }, seed: 1 } });
  await started(a, 2);
  expect(a.calls.created[1].config.values.n).toBe(9);
  expect(a.calls.destroyed).toBe(1);
  expect(s.wrap()).toBe(wrap);
});

test("the wheel reaches the instance on a new canvas too, after a preset as after a change", async () => {
  const a = visual("a");
  const s = await mount(a);
  fireEvent.click(screen.getByRole("button", { name: "Preset one" }));
  await started(a, 2);
  fireEvent.wheel(s.canvas(), { deltaY: 10 });
  expect(a.calls.pointer.filter((e) => e.type === "wheel")).toHaveLength(1);
});

test("the shared microphone is given to each instance as ctx.audio", async () => {
  const given = [];
  const audio = { attach: vi.fn((ctx) => (given.push({ ctx }), given.at(-1))) };
  const [a, b] = [visual("a"), visual("b")];
  const s = await mount(a, { audio });
  s.change(b);
  await started(b);
  expect(audio.attach).toHaveBeenCalledTimes(2);
  expect(a.calls.created[0].ctx.audio).toBe(given[0]);
  expect(b.calls.created[0].ctx.audio).toBe(given[1]);
  expect(given[1].ctx).toBe(b.calls.created[0].ctx);
});

test("with a key a new viewer is mounted, as the Library does it", async () => {
  const [a, b] = [visual("a"), visual("b")];
  const at = (stub) => <Viewer key={stub.entry.id} entry={stub.entry} active motionPref="off" backTo="Library" onBack={() => {}} />;
  const view = render(at(a));
  await started(a);
  const wrap = view.container.querySelector(".canvas-wrap");
  view.rerender(at(b));
  await started(b);
  expect(view.container.querySelector(".canvas-wrap")).not.toBe(wrap);
  expect(a.calls.destroyed).toBe(1);
  expect(a.calls.created[0].ctx.audio).toBeUndefined();
});
