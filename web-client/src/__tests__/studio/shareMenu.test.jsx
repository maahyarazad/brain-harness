// The website's texts while a video is recorded and saved. The browser shows its own downloads, so there is no progress.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { installRecorder, removeRecorder } from "./fakeRecorder.js";
import ShareMenu from "../../studio/components/ShareMenu.jsx";

let downloads;
let canvasRef;
beforeEach(() => {
  downloads = [];
  canvasRef = installRecorder(new Uint8Array(3_000_000));
  URL.createObjectURL = () => "blob:x";
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () {
    downloads.push(this.download);
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  removeRecorder();
  delete URL.createObjectURL;
  delete URL.revokeObjectURL;
});

const press = (name) => act(async () => fireEvent.click(screen.getByRole("button", { name })));

/** Every text the message ever had. */
function messages() {
  const seen = [];
  const watcher = new MutationObserver(() => {
    const text = screen.queryByRole("status")?.textContent;
    if (text && text !== seen.at(-1)) seen.push(text);
  });
  watcher.observe(document.body, { subtree: true, childList: true, characterData: true });
  return seen;
}

test("a video is downloaded, and nothing else is said", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const said = messages();
  render(<ShareMenu module={{}} config={{}} canvasRef={canvasRef} vizId="julia" name="Julia set" recordable />);
  await press("Record video");
  await press(/^Stop recording/);
  expect(said).toEqual(["Video saved."]);
  await press("Record video");
  await act(async () => vi.advanceTimersByTime(60_000));
  expect(said).toEqual(["Video saved.", "Recording stopped at the 60-second limit."]);
  expect(downloads).toHaveLength(2);
});
