// The website's section "Get the app" (specs/008-csharp-maui/spec.md, User Story 8). The apps have none:
// __tests__/app/downloads.test.jsx.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { installCanvasStub } from "./canvasStub.js";
import { EXAMPLE } from "../helpers/downloads.js";
import Root from "../../Root.jsx";

installCanvasStub();

const NAMES = {
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  android: "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15",
  iPhone: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1",
  linux: "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0",
};

const LIST = "/downloads/downloads.json";
const answer = (list, status = 200) => async () => new Response(typeof list === "string" ? list : JSON.stringify(list), { status });

/** The website with this list on the server (or with this `fetch`), in a browser that calls itself `name`. */
async function open(path, list, { name = NAMES.linux, touchPoints = 0 } = {}) {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(name);
  Object.defineProperty(navigator, "maxTouchPoints", { value: touchPoints, configurable: true });
  fetch.mockImplementation(typeof list === "function" ? list : answer(list));
  window.history.replaceState(null, "", path);
  render(<Root />);
  await screen.findByRole("heading", { level: 1, name: "Visualization Playground" });
  return userEvent.setup();
}
const header = () => within(screen.getByRole("navigation", { name: "Studio" })).getAllByRole("link");
const page = (name) => header().find((a) => a.textContent === name);
const PAGES = ["Studio", "Library", "Wiki", "My visualizations", "Get the app"];
const texts = (elements) => elements.map((e) => e.textContent);
const section = () => screen.getByRole("region", { name: "Get the app" });
const systems = async () => texts(await within(section()).findAllByRole("heading", { level: 3 }));
const downloads = async () => within(section()).findAllByRole("link", { name: /^Download / });
const NOTHING = "The apps can't be downloaded yet.";
const FAILED = "The list of downloads couldn't be loaded.";

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => {
  for (const [address] of fetch.mock.calls) expect(address).toBe(LIST); // FR-038
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete navigator.maxTouchPoints;
});

describe("nothing to offer", () => {
  test.each([
    ["no list on the server", answer("Not found", 404)],
    ["an empty list", []],
  ])("%s: the section says so", async (_, list) => {
    await open("/studio?view=apps", list);
    expect(await within(section()).findByText(NOTHING)).toHaveAttribute("role", "status");
    expect(within(section()).queryAllByRole("link")).toEqual([]);
    expect(within(section()).queryByRole("button")).toBeNull();
    expect(texts(header())).toEqual(PAGES);
  });

  test.each([
    ["no network", async () => Promise.reject(new TypeError("Failed to fetch"))],
    ["an error of the server", answer(EXAMPLE, 500)],
    ["a page in place of the list", answer("<!doctype html><title>Studio</title>")],
    ["something else than a list", answer({ files: EXAMPLE })],
  ])("%s: a message, and Try again", async (_, broken) => {
    const user = await open("/studio?view=apps", broken);
    expect(await within(section()).findByText(FAILED)).toHaveAttribute("role", "status");
    expect(within(section()).queryAllByRole("link")).toEqual([]);

    fetch.mockImplementation(answer(EXAMPLE));
    await user.click(within(section()).getByRole("button", { name: "Try again" }));
    expect(await downloads()).toHaveLength(4);
    expect(within(section()).queryByText(FAILED)).toBeNull();
    expect(within(section()).queryByRole("button")).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(within(section()).getByRole("heading", { level: 2 })).toHaveFocus(); // the button is gone
  });

  const good = EXAMPLE[2];
  test.each([
    ["another system", { system: "linux" }],
    ["another kind", { kind: "exe" }],
    ["a kind that every object has", { kind: "constructor" }],
    ["another address as name", { name: "https://example.com/VisualizationPlayground-1.apk" }],
    ["a name that leaves the folder", { name: "../VisualizationPlayground-1.2.3.apk" }],
    ["a name with a folder in it", { name: "VisualizationPlayground-1.2.3/../../x.apk" }],
    ["no name", { name: undefined }],
    ["no size", { bytes: undefined }],
    ["no SHA-256", { sha256: "abc" }],
    ["no version", { version: null }],
  ])("an entry with %s is left out", async (_, change) => {
    await open("/studio?view=apps", [null, "x", { ...good, ...change }, EXAMPLE[0]]);
    expect(await systems()).toEqual(["Windows"]);
    expect((await downloads()).map((a) => a.getAttribute("href"))).toEqual([`/downloads/${EXAMPLE[0].name}`]);
  });
});

test("the list is asked for once, and only by the section", async () => {
  const user = await open("/studio", EXAMPLE);
  await user.click(page("My visualizations"));
  expect(fetch).not.toHaveBeenCalled();
  await user.click(page("Get the app"));
  expect(await downloads()).toHaveLength(4);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("while the list loads, the section says so", async () => {
  await open("/studio?view=apps", () => new Promise(() => {}));
  expect(within(section()).getByRole("status")).toHaveTextContent("Loading the list of downloads…");
});

describe("the section", () => {
  test("opens from the header, and leads back to the Studio", async () => {
    const user = await open("/studio", EXAMPLE);
    expect(texts(header())).toEqual(PAGES);
    expect(page("Get the app")).toHaveAttribute("href", "/studio?view=apps");
    await user.click(page("Get the app"));
    expect(window.location.pathname + window.location.search).toBe("/studio?view=apps");
    expect(section()).toBeInTheDocument();
    expect(header().filter((a) => a.getAttribute("aria-current")).map((a) => a.textContent)).toEqual(["Get the app"]);

    await user.click(screen.getByRole("link", { name: "Back to the Studio" }));
    expect(window.location.pathname + window.location.search).toBe("/studio");
    expect(page("Studio")).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("region", { name: "Get the app" })).toBeNull();
  });

  test("offers every file with its kind, size and address", async () => {
    await open("/studio?view=apps", EXAMPLE);
    expect(texts(await downloads())).toEqual(["Download installer (96 MB)", "Download ZIP (121 MB)", "Download APK (20 MB)", "Download disk image (151 MB)"]);
    expect((await downloads()).map((a) => a.getAttribute("href"))).toEqual(EXAMPLE.map((f) => `/downloads/${f.name}`));
    expect(within(section()).getAllByText(/Version 1\.2\.3/)).toHaveLength(3);
    for (const f of EXAMPLE) expect(within(section()).getByText(f.sha256)).toBeInTheDocument();
  });

  test("says which systems, how to install and what the system will warn about", async () => {
    await open("/studio?view=apps", EXAMPLE);
    await downloads();
    for (const text of [/Windows 10 \(version 1809\) or later, 64-bit/, /Android 7\.0 or later, 64-bit ARM/, /macOS 14 or later/, /Run anyway/, /allow it/, /Open Anyway/, /no download for iPhone and iPad/]) {
      expect(within(section()).getByText(text)).toBeInTheDocument();
    }
  });

  test("names the licence, and leads to the source", async () => {
    await open("/studio?view=apps", EXAMPLE);
    await downloads();
    const link = (name) => within(section()).getByRole("link", { name });
    expect(link("GNU General Public License, version 3")).toHaveAttribute("href", "https://github.com/maahyarazad/visualization-playground/blob/main/LICENSE");
    expect(link("source code on GitHub")).toHaveAttribute("href", "https://github.com/maahyarazad/visualization-playground");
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
    expect(await systems()).toEqual(order);
  });

  test("a system without a file is not mentioned", async () => {
    await open("/studio?view=apps", EXAMPLE.filter((f) => f.system !== "mac"), { name: NAMES.mac });
    expect(await systems()).toEqual(["Windows", "Android"]);
    expect(section().textContent).not.toMatch(/\bmac/i);
  });

  test("a visualization keeps the link in the header, unmarked", async () => {
    await open("/library/julia", EXAMPLE);
    expect(page("Get the app")).not.toHaveAttribute("aria-current");
  });
});
