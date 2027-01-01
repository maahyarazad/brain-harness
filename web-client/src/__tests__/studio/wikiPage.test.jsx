// The Wiki's pages (specs/010-studio-library-wiki, Story 2, contracts/wiki-page.md § 2).
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import Root from "../../Root.jsx";
import { CATALOG } from "../../studio/catalog.js";
import { decodeConfig } from "../../studio/core/shareLink.js";
import { WIKI } from "../../studio/wiki/index.js";
import { stubReducedMotion } from "./browserStubs.js";
import { installCanvasStub } from "./canvasStub.js";

installCanvasStub();
beforeEach(() => {
  localStorage.clear();
  stubReducedMotion(false);
});
afterEach(() => {
  vi.restoreAllMocks();
  delete Element.prototype.scrollIntoView;
});

function openAt(path) {
  window.history.replaceState(null, "", path);
  render(<Root />);
  return userEvent.setup();
}
const address = () => window.location.pathname + window.location.search + window.location.hash;
const entryOf = (id) => CATALOG.find((e) => e.id === id);
const moduleOf = async (id) => (await entryOf(id).load()).default;
const heading = (name, level) => screen.findByRole("heading", { name, level });
const part = async (name) => (await heading(name, 3)).closest("section");

test("the list has 28 pages with their pictures, in the catalog's order, and the header marks Wiki", async () => {
  openAt("/wiki");
  await heading("Wiki", 2);
  const cards = [...document.querySelectorAll("ul.cards a")];
  expect(cards.map((a) => a.getAttribute("href")).sort()).toEqual(WIKI.map((w) => `/wiki/${w.id}`).sort());
  expect(cards).toHaveLength(28);
  for (const a of cards) expect(a.querySelector("img").getAttribute("src")).toMatch(/^\/thumbs\/[a-z-]+\.webp$/);
  const nav = within(screen.getByRole("navigation", { name: "Studio" }));
  expect(nav.getAllByRole("link").map((a) => a.textContent)).toEqual(["Studio", "Library", "Wiki", "My visualizations", "Get the app"]);
  expect(nav.getByRole("link", { name: "Wiki" })).toHaveAttribute("aria-current", "page");
  await waitFor(() => expect(document.title).toBe("Wiki · Visualization Playground"));
});

test("a card opens its page, and the way back is the list", async () => {
  const user = openAt("/wiki");
  await user.click(await screen.findByRole("link", { name: /^Julia set/ }));
  await heading("Julia set", 2);
  expect(address()).toBe("/wiki/julia");
  await waitFor(() => expect(document.title).toBe("Julia set · Wiki · Visualization Playground"));
  await user.click(screen.getByRole("link", { name: "← Wiki" }));
  await heading("Wiki", 2);
});

test("a page has all its parts in order, and shows each setting as the panel does", async () => {
  openAt("/wiki/julia");
  await part("Presets");
  expect([...document.querySelectorAll(".wiki-page h3")].map((h) => h.textContent)).toEqual(["The idea", "What to look for", "Try this", "Controls", "Settings", "Presets", "With sound"]);
  expect(screen.getByRole("link", { name: "Open in the Library" })).toHaveAttribute("href", "/library/julia");
  const module = await moduleOf("julia");
  const settings = await part("Settings");
  const names = [...settings.querySelectorAll("dt")].map((dt) => dt.querySelector(".wiki-name").textContent);
  expect(names).toEqual(module.knobs.filter((k) => !k.hidden).map((k) => k.label));
  const row = (name) => [...settings.querySelectorAll("dt")].find((dt) => dt.querySelector(".wiki-name").textContent === name);
  expect(row("Iteration limit")).toHaveTextContent("50 to 5,000, default 300");
  expect(row("c, real part")).toHaveTextContent("-2 to 2, default -0.8");
  expect(row("Smooth coloring")).toHaveTextContent("On or off, default on");
  expect(row("Palette")).toHaveTextContent("default Magma");
  expect(row("Quality")).toHaveTextContent("Low, Medium, or High, default Medium");
});

test("one with randomness explains its seed, and one with sound how it listens", async () => {
  openAt("/wiki/chaos-game");
  const settings = await part("Settings");
  expect(settings.querySelector("dl").lastElementChild.previousElementSibling).toHaveTextContent("Random seed");
});

test("one with sound opens in the Studio and says how it listens", async () => {
  openAt("/wiki/audio-fluid");
  const listening = await part("Listening");
  expect(listening).toHaveTextContent("The sound is sent to this site's server");
  expect(listening).toHaveTextContent("Download data");
  expect(screen.getByRole("link", { name: "Open in the Studio" })).toHaveAttribute("href", "/studio/audio-fluid");
});

test("the seven have a part for their sound version, with its picture, settings and presets", async () => {
  openAt("/wiki/boids");
  const sound = await part("With sound");
  expect(sound.id).toBe("sound");
  expect(within(sound).getByRole("link", { name: "Open in the Studio" })).toHaveAttribute("href", "/studio/audio-boids");
  expect(within(sound).getByRole("img")).toHaveAttribute("src", "/thumbs/audio-boids.webp");
  const settings = (await within(sound).findByRole("heading", { name: "Settings", level: 4 })).closest("section");
  const names = [...settings.querySelectorAll(".wiki-name")].map((n) => n.textContent);
  const module = await moduleOf("audio-boids");
  expect(names).toEqual([...module.knobs.filter((k) => !k.hidden).map((k) => k.label), "Random seed"]);
  expect([...sound.querySelectorAll("dt")].slice(0, 4).map((dt) => dt.textContent)).toEqual(["Low sounds", "Middle sounds", "Bright sounds", "Silence"]);
  const loud = await within(sound).findByRole("link", { name: "Loud" });
  await waitFor(() => expect(loud.getAttribute("href")).toMatch(/^\/studio\/audio-boids\?c=1\./));
  expect(within(sound).getByRole("heading", { name: "Listening", level: 4 })).toBeInTheDocument();
  expect(document.querySelectorAll("#settings, #sound-settings, #listening")).toHaveLength(3);
});

test("the older address of a sound version's page leads to that part", async () => {
  Element.prototype.scrollIntoView = vi.fn();
  openAt("/wiki/audio-boids");
  await part("With sound");
  expect(address()).toBe("/wiki/boids#sound");
});

test("a preset leads to the visualization with the preset's settings", async () => {
  const user = openAt("/wiki/julia");
  const presets = await part("Presets");
  const link = await within(presets).findByRole("link", { name: "Douady rabbit" });
  await waitFor(() => expect(link.getAttribute("href")).toMatch(/^\/library\/julia\?c=1\./));
  const { config, replaced } = await decodeConfig(await moduleOf("julia"), new URL(link.href).searchParams.get("c"));
  expect(config).toMatchObject({ presetId: "rabbit", values: { cRe: -0.123, cIm: 0.745 } });
  expect(replaced).toEqual([]);
  await user.click(link);
  expect(await screen.findByRole("button", { name: "Douady rabbit" })).toHaveAttribute("aria-pressed", "true");
});

test("opening one page loads one file of texts", async () => {
  const loads = WIKI.map((w) => vi.spyOn(w, "load"));
  openAt("/wiki/phyllotaxis");
  await part("Settings");
  expect(loads.filter((l) => l.mock.calls.length).map((l) => l.mock.calls.length)).toEqual([1]);
  expect(WIKI.find((w) => w.id === "phyllotaxis").load).toHaveBeenCalledOnce();
});

test("an address with a part scrolls to it", async () => {
  const seen = [];
  Element.prototype.scrollIntoView = function () {
    seen.push(this.id);
  };
  openAt("/wiki/boids#settings");
  await part("Settings");
  await waitFor(() => expect(seen).toEqual(["settings"]));
});

test("a page that doesn't exist says so and shows the list", async () => {
  openAt("/wiki/nothing");
  expect(await screen.findByText("That page doesn't exist. Pick one from the Wiki.")).toBeInTheDocument();
  await heading("Wiki", 2);
});

test("a page whose file cannot be read says so", async () => {
  vi.spyOn(WIKI.find((w) => w.id === "maze"), "load").mockRejectedValue(new Error("offline"));
  openAt("/wiki/maze");
  expect(await screen.findByRole("alert")).toHaveTextContent("This page couldn't load");
});
