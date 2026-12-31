// The licences of the app's libraries (specs/008-csharp-maui/tasks.md T095).
import { readFileSync } from "node:fs";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { installCanvasStub } from "../studio/canvasStub.js";
import { stubReducedMotion } from "../studio/browserStubs.js";
import { closeOne } from "../../app/back.js";
import { splitLicences } from "../../studio/components/Licences.jsx";
import Root from "../../Root.jsx";

vi.mock("../../studio/core/wording.js", () => import("../../app/wording.js"));

installCanvasStub();
const text = readFileSync("../app/licences.txt", "utf8");
beforeEach(() => {
  localStorage.clear();
  stubReducedMotion(true);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(text)));
});
afterEach(() => vi.unstubAllGlobals());

const link = () => screen.queryByRole("button", { name: "Licences" });
async function open(path) {
  window.history.replaceState(null, "", path);
  render(<Root />);
  await screen.findByRole("heading", { name: "Visualization Playground" });
}

test("the text has a part for every library, FFTW's first", () => {
  const { intro, parts } = splitLicences(text);
  expect(intro).toMatch(/^Visualization Playground is made with the libraries below\./);
  expect(parts[0].title).toMatch(/^FFTW [\d.]+ \(Windows and Android\)$/);
  expect(parts[0].text).toContain("https://fftw.org/pub/fftw/fftw-");
  expect(parts[0].text).toContain("GNU GENERAL PUBLIC LICENSE");
  for (const name of [".NET ", ".NET MAUI", ".NET for Android", "NAudio", "Windows App SDK", "WebView2", "react", "d3-delaunay", "Instrument Sans", "AndroidX"]) {
    expect(parts.some((part) => part.title.includes(name) && part.text.length > 100), name).toBe(true);
  }
  // Also with Windows' line ends
  expect(splitLicences(text.replaceAll("\r\n", "\n").replaceAll("\n", "\r\n"))).toEqual(splitLicences(text));
});

test.each(["/studio", "/studio?view=mine"])("%s has a link that opens them, read only then", async (path) => {
  await open(path);
  expect(fetch).not.toHaveBeenCalled();
  await userEvent.click(link());
  const dialog = await screen.findByRole("dialog", { name: "Licences" });
  await within(dialog).findByText(/^FFTW /, { selector: "summary" });
  expect(fetch).toHaveBeenCalledExactlyOnceWith("/licences.txt");
  await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("Android's Back closes them", async () => {
  await open("/studio");
  await userEvent.click(link());
  await screen.findByRole("dialog", { name: "Licences" });
  expect(closeOne()).toBe(true);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(closeOne()).toBe(false);
});

test("a visualization has no link", async () => {
  await open("/studio/julia");
  expect(link()).toBeNull();
});

test("when they cannot be read, it says so", async () => {
  fetch.mockResolvedValue(new Response("", { status: 404 }));
  await open("/studio");
  await userEvent.click(link());
  expect((await screen.findByRole("alert")).textContent).toBe("The licences could not be read.");
});
