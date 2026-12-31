// There were two kaleidoscopes, "kaleidoscope" without settings and "kaleidoscope-custom" with them. Only the second one
// is left, under the name Kaleidoscope (specs/009-sound-kaleidoscope-downloads, FR-010 and FR-011). Whatever was linked,
// saved or exported from either of them still opens.
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import Root from "../../../Root.jsx";
import { CATALOG, findEntry } from "../../../studio/catalog.js";
import { parseImport } from "../../../studio/core/exportFile.js";
import { defaultsOf } from "../../../studio/core/knobs.js";
import { decodeConfig, encodeConfig } from "../../../studio/core/shareLink.js";
import { createSaved } from "../../../studio/core/storage.js";
import { installCanvasStub } from "../canvasStub.js";

vi.mock("../../../api.js", () => ({
  getHealth: vi.fn().mockResolvedValue({ status: "ok" }),
  getCapabilities: vi.fn().mockResolvedValue({ tools: [], prompts: [] }),
}));

installCanvasStub();
beforeEach(() => localStorage.clear());

const IDS = ["kaleidoscope", "kaleidoscope-custom"];
const load = async (id) => (await findEntry(id).load()).default;
const openAt = (path) => {
  window.history.replaceState(null, "", path);
  render(<Root />);
};
const itsHeading = () => screen.findByRole("heading", { name: "Kaleidoscope", level: 2 });

test("the catalog has one Kaleidoscope, with presets and settings", async () => {
  expect(CATALOG.filter((e) => /kaleidoscope/i.test(e.name)).map((e) => [e.id, e.name])).toEqual([["kaleidoscope-custom", "Kaleidoscope"]]);
  const module = await load("kaleidoscope-custom");
  expect(module.name).toBe("Kaleidoscope");
  expect(module.presets.length).toBeGreaterThan(0);
  expect(module.knobs.length).toBeGreaterThan(0);
});

test("only the old id leads to it: any other unknown one is unknown", () => {
  expect(findEntry("kaleidoscope")).toBe(findEntry("kaleidoscope-custom"));
  for (const id of ["kaleidoscopes", "constructor", "", undefined, null]) expect(findEntry(id)).toBeNull();
});

describe.each(IDS)("%s", (id) => {
  test("its address opens the Kaleidoscope", async () => {
    openAt(`/studio/${id}`);
    expect(await itsHeading()).toBeInTheDocument();
  });

  test("a link with settings opens with them", async () => {
    const module = await load("kaleidoscope-custom");
    const config = { ...defaultsOf(module), values: { ...defaultsOf(module).values, zoom: 2, bass: 0 } };
    const { payload } = await encodeConfig(module, config);
    expect(await decodeConfig(await load(id), payload)).toMatchObject({ config, replaced: [] });
    openAt(`/studio/${id}?c=${payload}`);
    expect(await itsHeading()).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("a saved visualization opens", async () => {
    const { record } = createSaved({ name: "Mine", config: { vizId: id, values: {}, seed: 0 } });
    openAt(`/studio/saved/${record.id}`);
    expect(await screen.findByRole("heading", { name: /Mine|Kaleidoscope/, level: 2 })).toBeInTheDocument();
    expect(screen.queryByText(/isn't in this browser/)).toBeNull();
  });
});

test("an exported file with both comes back as two Kaleidoscopes", async () => {
  const items = IDS.map((vizId, i) => ({ name: `Number ${i + 1}`, config: { vizId, values: i ? { zoom: 2 } : {}, seed: 0 } }));
  const r = await parseImport(JSON.stringify({ format: "vizstudio", formatVersion: 1, items }), load);
  expect(r).toMatchObject({ ok: true, skipped: 0 });
  expect(r.items.map((item) => [item.name, item.config.vizId, item.config.values.zoom])).toEqual([
    ["Number 1", "kaleidoscope-custom", 1],
    ["Number 2", "kaleidoscope-custom", 2],
  ]);
});
