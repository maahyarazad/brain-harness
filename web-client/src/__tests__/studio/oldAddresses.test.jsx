// Everything that version 1.0.1 left in the world still opens, with its settings (specs/010-studio-library-wiki, SC-001).
// The visualizations themselves are replaced by one that writes down what it was started with.
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import Root from "../../Root.jsx";
import { CATALOG, findEntry } from "../../studio/catalog.js";
import { addressOf } from "../../studio/core/addresses.js";
import { parseImport } from "../../studio/core/exportFile.js";
import { LINKS_101, file101, record101 } from "../helpers/version101.js";
import { stubReducedMotion } from "./browserStubs.js";
import { installCanvasStub } from "./canvasStub.js";

installCanvasStub();

let started;
beforeEach(() => {
  localStorage.clear();
  stubReducedMotion(true);
  started = [];
  for (const entry of CATALOG) {
    const load = entry.load;
    vi.spyOn(entry, "load").mockImplementation(async () => {
      const module = (await load()).default;
      const create = (_canvas, config) => {
        started.push(config);
        return { update() {}, step() {}, render() {}, reset() {}, resize() {}, destroy() {} };
      };
      return { default: { ...module, create } };
    });
  }
});
afterEach(() => vi.restoreAllMocks());

async function openAt(path) {
  window.history.replaceState(null, "", path);
  const length = window.history.length;
  render(<Root />);
  await waitFor(() => expect(started).toHaveLength(1));
  expect(window.history.length, "a step was added to the history").toBe(length);
  expect(screen.queryByText(/settings (were|are)/i)).toBeNull();
  return started[0];
}

describe.each(LINKS_101)("$id", (link) => {
  const { id, opens, payload, config } = link;
  const entry = findEntry(opens);

  test("its address opens it", async () => {
    const shown = await openAt(`/studio/${id}`);
    expect(shown.vizId).toBe(opens);
    expect(window.location.pathname).toBe(addressOf(entry));
    expect(await screen.findByRole("heading", { level: 2, name: new RegExp(`^${entry.name.replace(/[()]/g, ".")}`) })).toBeInTheDocument();
  });

  test("a link opens it with the link's settings", async () => {
    const shown = await openAt(`/studio/${id}?c=${payload}`);
    expect(shown).toEqual({ ...config, vizId: opens });
    expect(window.location.pathname + window.location.search).toBe(addressOf(entry, { payload }));
  });

  test("a saved one opens with its settings", async () => {
    const record = record101(link);
    localStorage.setItem("vizstudio.v1.saved", JSON.stringify([record]));
    const shown = await openAt(`/studio/saved/${record.id}`);
    expect(shown).toEqual({ ...config, vizId: opens });
    expect(window.location.pathname).toBe(`/studio/saved/${record.id}`);
    expect(await screen.findByRole("heading", { level: 2, name: new RegExp(`^Saved ${id}`) })).toBeInTheDocument();
  });
});

test("an exported file comes back complete", async () => {
  const r = await parseImport(file101(), async (id) => (await findEntry(id).load()).default);
  expect(r).toMatchObject({ ok: true, skipped: 0, replaced: [] });
  expect(r.items.map((item) => item.config)).toEqual(LINKS_101.map(({ opens, config }) => ({ ...config, vizId: opens })));
});
