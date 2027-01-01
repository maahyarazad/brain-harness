// The Studio's one canvas (specs/010-studio-library-wiki/contracts/studio-stage.md §1).
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import Root from "../../Root.jsx";
import { STUDIO } from "../../studio/catalog.js";
import { createAudioController } from "../../studio/audio/audioController.js";
import { keepAwake } from "../../studio/core/host.js";
import { createSaved } from "../../studio/core/storage.js";
import { installCanvasStub } from "./canvasStub.js";
import { stubReducedMotion } from "./browserStubs.js";
import { makeStub } from "./helpers/stubModule.js";

vi.mock("../../api.js", () => ({ getHealth: vi.fn().mockResolvedValue({ status: "ok" }), getCapabilities: vi.fn().mockResolvedValue({ tools: [], prompts: [] }), sendChat: vi.fn(), runTool: vi.fn(), runPrompt: vi.fn() }));
vi.mock("../../studio/core/host.js", async (original) => ({ ...(await original()), keepAwake: vi.fn() }));
vi.mock("../../studio/audio/audioController.js", async (original) => ({ ...(await original()), createAudioController: vi.fn() }));

installCanvasStub();
let stubs;
let controllers;
beforeEach(() => {
  localStorage.clear();
  stubReducedMotion(false);
  stubs = {};
  for (const entry of STUDIO) {
    const random = entry.id === "audio-random";
    stubs[entry.id] = makeStub({ path: "gpu", actions: true, module: { id: entry.id, name: entry.name, actions: [{ id: "mic", label: "Microphone" }], ...(random ? { knobs: [], presets: [] } : {}) } });
    stubs[entry.id].entry.load = entry.load;
    vi.spyOn(entry, "load").mockResolvedValue({ default: stubs[entry.id].module });
  }
  controllers = [];
  createAudioController.mockImplementation(() => {
    controllers.push({ report() {}, setSoundGate() {}, destroy: vi.fn(), active: false });
    return controllers.at(-1);
  });
  keepAwake.mockClear();
});
afterEach(() => vi.restoreAllMocks());

const runs = (id, times = 1) => waitFor(() => expect(stubs[id].calls.created).toHaveLength(times));
const title = () => screen.getByRole("heading", { level: 2 }).textContent;
const picture = (name) => within(screen.getByRole("navigation", { name: "Visualizations" })).getByRole("link", { name });
const wrap = () => document.querySelector(".canvas-wrap");
function open(address) {
  window.history.replaceState(null, "", address);
  return render(<Root />);
}

test("/studio plays Random in one canvas, with the eleven pictures and no cards", async () => {
  open("/studio");
  await runs("audio-random");
  expect(title()).toBe("Random");
  expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
  expect(document.querySelectorAll("canvas")).toHaveLength(1);
  expect(document.querySelector(".card")).toBeNull();
  expect(screen.queryByRole("button", { name: /^←/ })).toBeNull();
  expect(within(screen.getByRole("navigation", { name: "Visualizations" })).getAllByRole("link")).toHaveLength(11);
  expect(picture("Random")).toHaveAttribute("aria-current", "true");
  expect(document.title).toBe("Visualization Playground by Maahyar Azad");
});

test("with reduced motion Random waits for Play", async () => {
  stubReducedMotion(true);
  open("/studio");
  await runs("audio-random");
  expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
});

test("a pick changes the picture in place and the address, and Back returns", async () => {
  open("/studio");
  await runs("audio-random");
  const place = wrap();
  fireEvent.click(picture("Boids"));
  await runs("audio-boids");
  expect(window.location.pathname).toBe("/studio/audio-boids");
  expect([title(), wrap() === place]).toEqual(["Boids", true]);
  expect(picture("Boids")).toHaveAttribute("aria-current", "true");
  expect(stubs["audio-random"].calls.destroyed).toBe(1);
  act(() => window.history.back());
  await runs("audio-random", 2);
  expect(window.location.pathname).toBe("/studio");
  expect([title(), wrap() === place]).toEqual(["Random", true]);
  fireEvent.click(picture("Boids"));
  await runs("audio-boids", 2);
  fireEvent.click(picture("Random"));
  await runs("audio-random", 3);
  expect(window.location.pathname).toBe("/studio");
});

test("/studio/audio-random is the same picture as /studio", async () => {
  open("/studio/audio-random");
  await runs("audio-random");
  expect(title()).toBe("Random");
});

test("an address opens its visualization in the same stage, with its settings beside it", async () => {
  open("/studio/audio-boids");
  await runs("audio-boids");
  expect(stubs["audio-random"].calls.created).toHaveLength(0);
  expect(screen.getByRole("heading", { name: "Settings" })).toBeInTheDocument();
  expect(document.querySelector(".viewer-wide")).toBeNull();
  fireEvent.click(picture("Random"));
  await runs("audio-random");
  expect(screen.queryByRole("heading", { name: "Settings" })).toBeNull();
  expect(document.querySelector(".viewer-wide")).not.toBeNull();
});

test("a saved one with sound opens in the stage, and a pick leads on from it", async () => {
  const { record } = createSaved({ name: "My flock", config: { vizId: "audio-boids", values: { n: 9 }, seed: 3 } });
  open(`/studio/saved/${record.id}`);
  await runs("audio-boids");
  expect(stubs["audio-boids"].calls.created[0].config.values.n).toBe(9);
  expect(title()).toBe("My flock · Boids");
  fireEvent.click(picture("Boids"));
  await runs("audio-boids", 2);
  expect(stubs["audio-boids"].calls.created[1].config.values.n).toBe(5);
  expect(title()).toBe("Boids");
});

test("an unknown name shows Random with a message, until something is picked", async () => {
  open("/studio/nothing");
  await runs("audio-random");
  expect(screen.getByText(/doesn't exist/)).toBeInTheDocument();
  fireEvent.click(picture("Boids"));
  await runs("audio-boids");
  expect(screen.queryByText(/doesn't exist/)).toBeNull();
});

describe("the microphone", () => {
  test("is one for all picks, presets and Reset, and ends when the Studio is left", async () => {
    open("/studio");
    await runs("audio-random");
    stubs["audio-random"].calls.created[0].ctx.audio.active; // given to each
    fireEvent.click(picture("Boids"));
    await runs("audio-boids");
    fireEvent.click(screen.getByRole("button", { name: "Preset one" }));
    await runs("audio-boids", 2);
    fireEvent.click(screen.getByRole("button", { name: "Reset to defaults" }));
    await runs("audio-boids", 3);
    fireEvent.click(picture("Julia set"));
    await runs("audio-julia");
    expect(controllers).toHaveLength(1);
    expect(controllers[0].destroy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("link", { name: "Library" }));
    await screen.findByPlaceholderText("Search visualizations");
    expect(controllers[0].destroy).toHaveBeenCalledTimes(1);
    expect(stubs["audio-julia"].calls.destroyed).toBe(1);
  });
});

describe("the screen is kept on", () => {
  const awake = () => keepAwake.mock.lastCall[0];
  test.each([
    ["Microphone", () => fireEvent.click(screen.getByRole("button", { name: "Microphone" }))],
    ["a pick", () => fireEvent.click(picture("Boids"))],
    ["Pause and Play", () => { fireEvent.click(screen.getByRole("button", { name: "Pause" })); fireEvent.click(screen.getByRole("button", { name: "Play" })); }],
  ])("not while Random plays by itself, but after %s", async (_, act) => {
    open("/studio");
    await runs("audio-random");
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
    expect(awake()).toBe(false);
    act();
    await waitFor(() => expect(awake()).toBe(true));
  });
});
