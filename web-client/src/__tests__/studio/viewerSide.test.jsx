// The column beside the picture (specs/010-studio-library-wiki, Story 2): Presets and Settings stand where the
// explanation was, which is in the Wiki now.
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test } from "vitest";
import Root from "../../Root.jsx";
import { CATALOG } from "../../studio/catalog.js";
import { wikiAddressOf } from "../../studio/core/addresses.js";
import { stubReducedMotion } from "./browserStubs.js";
import { installCanvasStub } from "./canvasStub.js";

installCanvasStub();
beforeEach(() => {
  localStorage.clear();
  stubReducedMotion(false);
});

function openAt(path) {
  window.history.replaceState(null, "", path);
  render(<Root />);
  return userEvent.setup();
}
const side = () => document.querySelector(".viewer-side");
const settings = () => screen.findByRole("heading", { name: "Settings", level: 3 });

test("Presets and Settings come first, and the explanation is not in the viewer", async () => {
  openAt("/library/boids");
  await settings();
  expect(side().firstElementChild).toHaveClass("settings-sheet");
  expect([...side().querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["Presets", "Settings"]);
  expect(document.querySelector("details")).toBeNull();
  expect(side()).not.toHaveTextContent("Nobody leads");
});

test.each(["boids", "audio-fluid"])("%s: How it works leads to its page in the Wiki", async (id) => {
  const entry = CATALOG.find((e) => e.id === id);
  const user = openAt(`/${id === "boids" ? "library" : "studio"}/${id}`);
  const link = await screen.findByRole("link", { name: "How it works" });
  expect(link).toHaveAttribute("href", wikiAddressOf(entry));
  await user.click(link);
  expect(await screen.findByRole("heading", { name: "The idea" })).toBeInTheDocument();
  expect(window.location.pathname).toBe(`/wiki/${id}`);
});

test("the settings are still there after reading the explanation", async () => {
  const user = openAt("/library/phyllotaxis");
  await user.click(await screen.findByRole("button", { name: "90° (four arms)" }));
  await user.click(screen.getByRole("link", { name: "How it works" }));
  await screen.findByRole("heading", { name: "The idea" });
  window.history.back();
  const preset = await screen.findByRole("button", { name: "90° (four arms)" });
  await waitFor(() => expect(preset).toHaveAttribute("aria-pressed", "true"));
  expect(window.location.pathname + window.location.search).toBe("/library/phyllotaxis");
});

test("interactive ones say in one line how to play with them, others say nothing", async () => {
  openAt("/library/boids");
  await settings();
  expect(screen.getByText(CATALOG.find((e) => e.id === "boids").controls)).toHaveClass("viewer-hint");
  expect(CATALOG.find((e) => e.id === "boids").controls).toMatch(/Shift/);
  expect(screen.getByRole("img", { name: /^Boids/ })).toHaveAccessibleDescription(/Shift/);
});

test("without interaction there is no such line", async () => {
  openAt("/library/phyllotaxis");
  await settings();
  expect(document.querySelector(".viewer-hint")).toBeNull();
});
