// The Library (specs/010-studio-library-wiki, Story 1): the visualizations without sound have a section of their own.
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import Root from "../../Root.jsx";
import { LIBRARY, STUDIO } from "../../studio/catalog.js";
import { createSaved } from "../../studio/core/storage.js";
import { stubReducedMotion } from "./browserStubs.js";
import { installCanvasStub } from "./canvasStub.js";

installCanvasStub();
beforeEach(() => {
  localStorage.clear();
  stubReducedMotion(false);
});
afterEach(() => vi.restoreAllMocks());

function openAt(path) {
  window.history.replaceState(null, "", path);
  render(<Root />);
  return userEvent.setup();
}
const address = () => window.location.pathname + window.location.search;
const cards = () => [...document.querySelectorAll("ul.cards a")].map((a) => a.getAttribute("href"));
const section = (name) => screen.findByRole("heading", { name, level: 2 });
const nav = () => within(screen.getByRole("navigation", { name: "Studio" }));
const current = () => nav().getAllByRole("link").filter((a) => a.getAttribute("aria-current")).map((a) => a.textContent);

test("lists the 24 visualizations without sound in five categories, with counts", async () => {
  openAt("/library");
  await section("Number patterns");
  expect([...document.querySelectorAll(".catalog-section h2")].map((h) => h.textContent)).toEqual([
    "Simulation and emergence", "Number patterns", "Fractals", "Geometry and dynamics", "Algorithm visualizations",
  ]);
  expect(cards().sort()).toEqual(LIBRARY.map((e) => `/library/${e.id}`).sort());
  expect(cards()).toHaveLength(24);
  const chips = within(screen.getByRole("group", { name: "Category" })).getAllByRole("button");
  expect(chips.map((b) => b.textContent)).toEqual(["All24", "Simulation and emergence7", "Number patterns5", "Fractals5", "Geometry and dynamics5", "Algorithm visualizations2"]);
  await waitFor(() => expect(document.title).toBe("Library · Visualization Playground"));
});

test("search and category are in the address, and a link with them opens filtered", async () => {
  const user = openAt("/library?category=fractals");
  await section("Fractals");
  expect(cards()).toHaveLength(5);
  const before = window.history.length;
  await user.type(screen.getByPlaceholderText("Search visualizations"), "julia");
  expect(address()).toBe("/library?q=julia&category=fractals");
  expect(cards()).toEqual(["/library/julia"]);
  expect(window.history.length).toBe(before);
});

test("a card opens its visualization, and the way back keeps the search", async () => {
  const user = openAt("/library?q=golden");
  await user.click(await screen.findByRole("link", { name: /Phyllotaxis/ }));
  expect(await section("Phyllotaxis")).toBeInTheDocument();
  expect(address()).toBe("/library/phyllotaxis");
  await user.click(screen.getByRole("button", { name: "← Library" }));
  expect(await screen.findByPlaceholderText("Search visualizations")).toHaveValue("golden");
  expect(address()).toBe("/library?q=golden");
});

test("the way back from a visualization opened by its address is the whole Library", async () => {
  const user = openAt("/library/phyllotaxis");
  await section("Phyllotaxis");
  await user.click(screen.getByRole("button", { name: "← Library" }));
  await section("Number patterns");
  expect(address()).toBe("/library");
});

test.each([
  ["/studio", "Studio"],
  ["/studio/audio-dunes", "Studio"],
  ["/library", "Library"],
  ["/library/phyllotaxis", "Library"],
  ["/studio?view=mine", "My visualizations"],
])("on %s the header marks %s", async (path, marked) => {
  openAt(path);
  await screen.findAllByRole("heading", { level: 2 });
  expect(nav().getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual(
    expect.arrayContaining([["Studio", "/studio"], ["Library", "/library"], ["Wiki", "/wiki"], ["My visualizations", "/studio?view=mine"], ["Get the app", "/studio?view=apps"]])
  );
  expect(current()).toEqual([marked]);
});

test("a saved one without sound opens in the Library's viewer", async () => {
  const { record } = createSaved({ name: "My spiral", config: { vizId: "phyllotaxis", values: { spacing: 9 }, seed: 0, view: null, input: null, presetId: null } });
  openAt(`/studio/saved/${record.id}`);
  expect(await screen.findByRole("heading", { name: /My spiral/ })).toBeInTheDocument();
  expect(current()).toEqual(["Library"]);
  expect(screen.getByRole("button", { name: "← Library" })).toBeInTheDocument();
});

test("saved ones are listed above the Library", async () => {
  createSaved({ name: "Mine", config: { vizId: "phyllotaxis", values: {}, seed: 0, view: null, input: null, presetId: null } });
  openAt("/library");
  await section("Number patterns");
  expect(await section("My visualizations")).toBeInTheDocument();
});

test("an unknown name shows the Library with a message", async () => {
  openAt("/library/not-a-thing");
  expect(await screen.findByText(/That visualization doesn't exist/)).toBeInTheDocument();
  await section("Number patterns");
});

test("the browser's Back returns from a visualization to the Library", async () => {
  const user = openAt("/library");
  await user.click(await screen.findByRole("link", { name: /Phyllotaxis/ }));
  await section("Phyllotaxis");
  act(() => {
    window.history.replaceState(null, "", "/library");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await section("Number patterns");
});

test("the Studio shows those with sound, and none of the Library", async () => {
  openAt("/studio");
  await screen.findAllByRole("heading", { level: 2 });
  const shown = [...document.querySelectorAll("main a")].map((a) => a.getAttribute("href"));
  for (const e of STUDIO) expect(shown).toContain(`/studio/${e.id}`);
  expect(shown.filter((h) => h.startsWith("/library/"))).toEqual([]);
});
