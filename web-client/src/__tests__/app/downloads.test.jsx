// The apps offer no downloads, whatever is published (specs/008-csharp-maui/spec.md, FR-036). That nothing of the section
// is in their files is checked in swaps.test.js and by the build itself (build/checkAppBuild.js).
import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { installCanvasStub } from "../studio/canvasStub.js";
import { stubReducedMotion } from "../studio/browserStubs.js";
import Root from "../../Root.jsx";

vi.mock("../../studio/components/Downloads.jsx", () => import("../../app/NoDownloads.jsx"));
vi.mock("../../studio/core/wording.js", () => import("../../app/wording.js"));

installCanvasStub();
beforeEach(() => {
  localStorage.clear();
  stubReducedMotion(true);
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => {
  expect(fetch).not.toHaveBeenCalled(); // not even a question for the list
  vi.unstubAllGlobals();
});

test.each(["/studio", "/studio?view=mine", "/studio?view=apps", "/studio/julia"])("%s has no way to them", async (path) => {
  window.history.replaceState(null, "", path);
  render(<Root />);
  const header = await screen.findByRole("navigation", { name: "Studio" });
  expect(within(header).getAllByRole("link").map((a) => a.textContent)).toEqual(["Studio", "Library", "Wiki", "My visualizations"]);
  expect(document.querySelector('a[href*="view=apps"], a[href*="/downloads/"]')).toBeNull();
  expect(screen.queryByText(/get the app|installer|\.apk|\.dmg/i)).toBeNull();
});

test("the section's address shows the Studio", async () => {
  window.history.replaceState(null, "", "/studio?view=apps");
  render(<Root />);
  const header = await screen.findByRole("navigation", { name: "Studio" });
  expect(within(header).getByRole("link", { name: "Studio" })).toHaveAttribute("aria-current", "page");
});
