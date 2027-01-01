// Full screen and Android's Back with the real Viewer, SaveDialog and SettingsSheet (T059).
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { installApp, removeApp } from "./fakeApp.js";
import { installCanvasStub } from "../studio/canvasStub.js";
import { stubReducedMotion } from "../studio/browserStubs.js";
import { startBridge } from "../../app/bridge.js";
import { startBack } from "../../app/back.js";
import * as fullscreen from "../../app/fullscreen.js";
import Root from "../../Root.jsx";

vi.mock("../../studio/core/fullscreen.js", () => import("../../app/fullscreen.js"));
vi.mock("../../studio/core/host.js", () => import("../../app/host.js"));

installCanvasStub();
let app;
let stopBack;
beforeEach(async () => {
  localStorage.clear();
  stubReducedMotion(true);
  app = installApp();
  startBridge();
  stopBack = startBack();
});
afterEach(() => {
  stopBack();
  removeApp();
});

const say = (message) => act(async () => app.say(message));
const answerScreen = () => (app.onMessage = (m) => m.t === "screen" && queueMicrotask(() => act(() => app.say({ t: "screen", full: m.full }))));
async function pressBack(id) {
  await say({ t: "back", id });
  return app.of("back.done").find((m) => m.id === id)?.handled;
}

async function openJulia() {
  window.history.replaceState(null, "", "/library/julia");
  render(<Root />);
  await screen.findByRole("heading", { name: "Settings" });
  return { user: userEvent.setup(), wrap: document.querySelector(".canvas-wrap") };
}

test("the picture fills the page when the app has answered, and Escape and the button leave", async () => {
  const { user, wrap } = await openJulia();
  await user.click(screen.getByRole("button", { name: "Full screen" }));
  expect(app.of("screen")).toEqual([{ t: "screen", full: true }]);
  expect(wrap).not.toHaveClass("app-fullscreen"); // not yet

  answerScreen();
  await say({ t: "screen", full: true });
  expect(wrap).toHaveClass("app-fullscreen");
  fireEvent.keyDown(document.activeElement, { key: "Escape" });
  await screen.findByRole("button", { name: "Full screen" });
  expect(wrap).not.toHaveClass("app-fullscreen");

  await user.click(screen.getByRole("button", { name: "Full screen" }));
  await user.click(await screen.findByRole("button", { name: "Exit full screen" }));
  await screen.findByRole("button", { name: "Full screen" });
  expect(app.of("screen").map((m) => m.full)).toEqual([true, false, true, false]);
});

test("the system can end full screen by itself", async () => {
  const { user, wrap } = await openJulia();
  answerScreen();
  await user.click(screen.getByRole("button", { name: "Full screen" }));
  await screen.findByRole("button", { name: "Exit full screen" });
  await say({ t: "screen", full: false });
  expect(wrap).not.toHaveClass("app-fullscreen");
  expect(screen.getByRole("button", { name: "Full screen" })).toBeInTheDocument();
});

test("leaving the visualization leaves full screen", async () => {
  const { user } = await openJulia();
  answerScreen();
  await user.click(screen.getByRole("button", { name: "Full screen" }));
  await screen.findByRole("button", { name: "Exit full screen" });
  await user.click(screen.getByRole("button", { name: "← Library" }));
  expect(app.of("screen").at(-1)).toEqual({ t: "screen", full: false });
});

test("without an answer nothing changes, and a late one is taken back", async () => {
  vi.useFakeTimers();
  try {
    const el = document.body.appendChild(document.createElement("div"));
    const entering = fullscreen.enterFullscreen(el);
    await vi.advanceTimersByTimeAsync(2000);
    expect(await entering).toEqual({ ok: false });
    app.say({ t: "screen", full: true });
    expect(fullscreen.isFullscreen(el)).toBe(false);
    expect(app.of("screen").at(-1)).toEqual({ t: "screen", full: false });
    el.remove();
  } finally {
    vi.useRealTimers();
  }
});

test("Back closes full screen, then the dialog, then the settings panel, then nothing", async () => {
  const { user, wrap } = await openJulia();
  answerScreen();
  await user.click(screen.getByRole("button", { name: "Presets and settings" }));
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  await act(async () => fullscreen.enterFullscreen(wrap));
  expect(wrap).toHaveClass("app-fullscreen");

  expect(await pressBack(1)).toBe(true);
  await waitFor(() => expect(wrap).not.toHaveClass("app-fullscreen"));
  expect(document.querySelector("dialog")).not.toBeNull();

  expect(await pressBack(2)).toBe(true);
  expect(document.querySelector("dialog")).toBeNull();
  const panel = document.querySelector(".settings-sheet");
  expect(panel.dataset.open).toBe("true");

  expect(await pressBack(3)).toBe(true);
  expect(panel.dataset.open).toBe("false");

  expect(await pressBack(4)).toBe(false);
  expect(app.of("back.done")).toHaveLength(4);
});
