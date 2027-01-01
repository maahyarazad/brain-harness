// Presets and Settings in a panel that slides up on phones (specs/007-kaleidoscope-random, Story 8). jsdom applies no
// layout, so this covers what the panel does; gpu/settingsSheet.gpu.test.js covers how it looks.
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Viewer from "../../studio/components/Viewer.jsx";
import { installCanvasStub } from "./canvasStub.js";
import { stubReducedMotion } from "./browserStubs.js";
import { makeStub } from "./helpers/stubModule.js";
import { CATALOG } from "../../studio/catalog.js";

installCanvasStub();

beforeEach(() => {
  localStorage.clear();
  stubReducedMotion(false);
});

const viewer = (entry) => <Viewer entry={entry} active motionPref="off" onBack={() => {}} />;
const toggle = () => screen.getByRole("button", { name: "Presets and settings" });
const sheet = () => document.querySelector(".settings-sheet");
const isOpen = () => sheet().dataset.open === "true";

async function mount() {
  const stub = makeStub();
  const view = render(viewer(stub.entry));
  await screen.findByRole("heading", { name: "Settings" });
  return { ...view, stub, user: userEvent.setup() };
}

function drag(by, end = "pointerUp") {
  const head = sheet().querySelector(".sheet-head");
  fireEvent.pointerDown(head, { pointerId: 1, clientY: 400 });
  fireEvent.pointerMove(head, { pointerId: 1, clientY: 400 + by });
  fireEvent[end](head, { pointerId: 1, clientY: 400 + by });
}

describe("the sliding panel", () => {
  test("starts closed; the button names it, opens it and moves the focus to Close", async () => {
    const { user } = await mount();
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(toggle()).toHaveAttribute("aria-controls", sheet().id);
    expect(isOpen()).toBe(false);
    await user.click(toggle());
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    expect(isOpen()).toBe(true);
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
    expect(sheet()).toContainElement(screen.getByRole("heading", { name: "Presets" }));
    expect(sheet()).toContainElement(screen.getByRole("heading", { name: "Settings" }));
  });

  test("Close and Escape close it, and the focus returns to the button", async () => {
    const { user } = await mount();
    await user.click(toggle());
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(isOpen()).toBe(false);
    expect(toggle()).toHaveFocus();
    await user.click(toggle());
    await user.keyboard("{Escape}");
    expect(isOpen()).toBe(false);
    expect(toggle()).toHaveFocus();
  });

  test("swiping its top bar down closes it; a short or an interrupted swipe does not", async () => {
    const { user } = await mount();
    await user.click(toggle());
    drag(30);
    expect(isOpen()).toBe(true);
    drag(100, "pointerCancel");
    expect(isOpen()).toBe(true);
    expect(sheet().style.transform).toBe("");
    drag(100);
    expect(isOpen()).toBe(false);
    expect(sheet().style.transform).toBe("");
  });

  test("it stays open while presets and settings change", async () => {
    const { user, stub } = await mount();
    await user.click(toggle());
    await user.click(screen.getByRole("button", { name: "Preset one" }));
    expect(stub.calls.created.at(-1).config.values.n).toBe(7);
    expect(isOpen()).toBe(true);
    await user.click(screen.getByRole("button", { name: "Reset to defaults" }));
    expect(isOpen()).toBe(true);
  });

  test("another visualization starts with it closed", async () => {
    const { user, rerender } = await mount();
    await user.click(toggle());
    rerender(viewer({ ...makeStub().entry, id: "other" }));
    await waitFor(() => expect(isOpen()).toBe(false));
  });

  test("one with nothing to set, as Random: no button and no panel", async () => {
    const random = (await CATALOG.find((e) => e.id === "audio-random").load()).default;
    render(viewer(makeStub({ module: { knobs: random.knobs, presets: random.presets } }).entry));
    await screen.findByRole("button", { name: "Save" });
    await waitFor(() => expect(document.querySelector(".canvas-loading")).toBeNull());
    expect(screen.queryByRole("button", { name: "Presets and settings" })).toBeNull();
    expect(sheet()).toBeNull();
  });

  test("a visualization that cannot run here has none either", async () => {
    render(viewer(makeStub({ unsupported: true }).entry));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
    await waitFor(() => expect(sheet()).toBeNull());
    expect(screen.queryByRole("button", { name: "Presets and settings" })).toBeNull();
  });
});
