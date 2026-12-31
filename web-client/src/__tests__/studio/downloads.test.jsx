// The website's section "Get the app" (specs/008-csharp-maui/spec.md, User Story 8). The apps have none:
// __tests__/app/downloads.test.jsx.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { installCanvasStub } from "./canvasStub.js";
import { EXAMPLE } from "../helpers/downloads.js";

installCanvasStub();

const NAMES = {
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  android: "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15",
  iPhone: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1",
  linux: "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0",
};

/** The website with this list, in a browser that calls itself `name`. The list is read when the modules are loaded. */
async function open(path, list, { name = NAMES.linux, touchPoints = 0 } = {}) {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(name);
  Object.defineProperty(navigator, "maxTouchPoints", { value: touchPoints, configurable: true });
  vi.resetModules();
  vi.doMock("../../studio/downloads.json", () => ({ default: list }));
  const { default: Root } = await import("../../Root.jsx");
  window.history.replaceState(null, "", path);
  render(<Root />);
  await screen.findByRole("heading", { level: 1, name: "Visualization Playground" });
  return userEvent.setup();
}
const header = () => within(screen.getByRole("navigation", { name: "Studio" })).getAllByRole("link");
const texts = (elements) => elements.map((e) => e.textContent);
const section = () => screen.getByRole("region", { name: "Get the app" });
const systems = () => texts(within(section()).getAllByRole("heading", { level: 3 }));
const downloads = () => within(section()).getAllByRole("link");

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => {
  expect(fetch).not.toHaveBeenCalled(); // FR-038
  vi.doUnmock("../../studio/downloads.json");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete navigator.maxTouchPoints;
});

describe("nothing is published", () => {
  test("the header has the two links of always", async () => {
    await open("/studio", []);
    expect(texts(header())).toEqual(["Catalog", "My visualizations"]);
  });

  test("the section's address shows the catalog", async () => {
    await open("/studio?view=apps", []);
    expect(screen.getByRole("heading", { name: "Number patterns" })).toBeInTheDocument();
    expect(header()[0]).toHaveAttribute("aria-current", "page");
    expect(screen.queryByText(/get the app/i)).toBeNull();
  });
});

describe("the section", () => {
  test("opens from the header, and leads back to the catalog", async () => {
    const user = await open("/studio", EXAMPLE);
    expect(texts(header())).toEqual(["Catalog", "My visualizations", "Get the app"]);
    expect(header()[2]).toHaveAttribute("href", "/studio?view=apps");
    await user.click(header()[2]);
    expect(window.location.pathname + window.location.search).toBe("/studio?view=apps");
    expect(section()).toBeInTheDocument();
    expect(header().map((a) => a.getAttribute("aria-current"))).toEqual([null, null, "page"]);
    expect(screen.queryByRole("heading", { name: "Number patterns" })).toBeNull();

    await user.click(screen.getByRole("link", { name: "Back to catalog" }));
    expect(window.location.pathname + window.location.search).toBe("/studio");
    expect(screen.getByRole("heading", { name: "Number patterns" })).toBeInTheDocument();
  });

  test("offers every file with its kind, size and address", async () => {
    await open("/studio?view=apps", EXAMPLE);
    expect(texts(downloads())).toEqual(["Download installer (96 MB)", "Download ZIP (121 MB)", "Download APK (20 MB)", "Download disk image (151 MB)"]);
    expect(downloads().map((a) => a.getAttribute("href"))).toEqual(
      EXAMPLE.map((f) => `https://github.com/maahyarazad/brain-harness/releases/download/app-v1.2.3/${f.name}`)
    );
    expect(within(section()).getAllByText(/Version 1\.2\.3/)).toHaveLength(3);
    for (const f of EXAMPLE) expect(within(section()).getByText(f.sha256)).toBeInTheDocument();
  });

  test("says which systems, how to install and what the system will warn about", async () => {
    await open("/studio?view=apps", EXAMPLE);
    for (const text of [/Windows 10 \(version 1809\) or later, 64-bit/, /Android 7\.0 or later, 64-bit ARM/, /macOS 14 or later/, /Run anyway/, /allow it/, /Open Anyway/, /no download for iPhone and iPad/]) {
      expect(within(section()).getByText(text)).toBeInTheDocument();
    }
  });

  test.each([
    ["Windows", { name: NAMES.windows }, ["Windows", "Android", "Mac"]],
    ["Android", { name: NAMES.android, touchPoints: 5 }, ["Android", "Windows", "Mac"]],
    ["a Mac", { name: NAMES.mac }, ["Mac", "Windows", "Android"]],
    ["an iPhone", { name: NAMES.iPhone, touchPoints: 5 }, ["Windows", "Android", "Mac"]],
    ["an iPad, which calls itself a Mac", { name: NAMES.mac, touchPoints: 5 }, ["Windows", "Android", "Mac"]],
    ["Linux", {}, ["Windows", "Android", "Mac"]],
  ])("on %s, the visitor's own system comes first", async (_, browser, order) => {
    await open("/studio?view=apps", EXAMPLE, browser);
    expect(systems()).toEqual(order);
  });

  test("a system without a file is not mentioned", async () => {
    await open("/studio?view=apps", EXAMPLE.filter((f) => f.system !== "mac"), { name: NAMES.mac });
    expect(systems()).toEqual(["Windows", "Android"]);
    expect(section().textContent).not.toMatch(/\bmac/i);
  });

  test("a visualization keeps the link in the header, unmarked", async () => {
    await open("/studio/julia", EXAMPLE);
    expect(header()[2]).toHaveTextContent("Get the app");
    expect(header()[2]).not.toHaveAttribute("aria-current");
  });
});
