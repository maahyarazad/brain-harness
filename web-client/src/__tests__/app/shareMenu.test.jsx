// Saving a video in the app: the progress, then where it is (specs/008-csharp-maui/tasks.md T088).
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { installApp, removeApp } from "./fakeApp.js";
import { installRecorder, removeRecorder } from "../studio/fakeRecorder.js";
import { startBridge } from "../../app/bridge.js";
import { PIECE_BYTES } from "../../app/host.js";
import ShareMenu from "../../studio/components/ShareMenu.jsx";

vi.mock("../../studio/core/host.js", () => import("../../app/host.js"));
vi.mock("../../studio/core/wording.js", () => import("../../app/wording.js"));

const PIECES = 5;
let app;
let canvasRef;
beforeEach(() => {
  app = installApp();
  startBridge();
  canvasRef = installRecorder(new Uint8Array(PIECE_BYTES * PIECES));
});
afterEach(() => {
  vi.useRealTimers();
  removeApp();
  removeRecorder();
});

const say = (message) => act(async () => app.say(message));
const next = async (index) => {
  await say({ t: "file.next", id: app.of("file.start").at(-1).id, index });
  if (index < PIECES) await vi.waitFor(() => expect(app.of("file.piece").at(-1).index).toBe(index));
};
const show = (props) => render(<ShareMenu module={{}} config={{}} canvasRef={canvasRef} vizId="julia" name="Julia set" recordable {...props} />);
const record = () => act(async () => fireEvent.click(screen.getByRole("button", { name: "Record video" })));
const stop = () => act(async () => fireEvent.click(screen.getByRole("button", { name: /^Stop recording/ })));
const message = () => screen.queryByRole("status")?.textContent;

test("a video shows how much of it is saved, then where it is", async () => {
  show();
  await record();
  await stop();
  const [file] = app.of("file.start");
  expect(file).toMatchObject({ type: "video/mp4", size: PIECE_BYTES * PIECES });
  expect(file.name).toMatch(/^julia-\d{8}-\d{6}\.mp4$/);
  expect(message()).not.toBe("Video saved."); // not yet
  await next(0);
  expect(message()).toBe("Saving… 0%");
  await next(1);
  await next(2);
  expect(message()).toBe("Saving… 40%");
  for (const index of [3, 4, 5]) await next(index);
  expect(app.of("file.end")).toHaveLength(1);
  await say({ t: "done", id: file.id, ok: true, where: "Movies/Visualization Playground" });
  expect(message()).toBe("Saved to Movies/Visualization Playground.");
});

test("when it cannot be saved, it says why", async () => {
  show();
  await record();
  await stop();
  await say({ t: "done", id: app.of("file.start")[0].id, ok: false, error: "no-space" });
  expect(message()).toBe("Not saved: there isn't enough free space on this device.");
});

test("at the limit it says so before the progress and the place", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  show();
  await record();
  await act(async () => vi.advanceTimersByTime(60_000));
  expect(message()).toBe("Recording stopped at the 60-second limit.");
  await next(0);
  await next(1);
  expect(message()).toBe("Recording stopped at the 60-second limit. Saving… 20%");
  await say({ t: "done", id: app.of("file.start")[0].id, ok: true, where: "Movies/Visualization Playground" });
  expect(message()).toBe("Recording stopped at the 60-second limit. Saved to Movies/Visualization Playground.");
});

test("a cancelled recording is not saved", async () => {
  const { rerender, unmount } = show();
  await record();
  await act(async () => rerender(<ShareMenu module={{}} config={{}} canvasRef={canvasRef} vizId="julia" name="Julia set" recordable active={false} />));
  expect(message()).toBe("Recording cancelled.");
  await record();
  const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  hidden.mockRestore();
  expect(message()).toBe("Recording cancelled: the app was hidden.");
  await record();
  unmount();
  await new Promise((r) => setTimeout(r, 20));
  expect(app.of("file.start")).toEqual([]);
});
