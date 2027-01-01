// The module's settings, presets and share links (specs/006-sync-audio-visual/data-model.md §3, FR-029):
// the palette is the only setting, there are no presets, and the microphone is the only source.
import { describe, expect, test } from "vitest";
import { findEntry } from "../../../studio/catalog.js";
import { defaultsOf } from "../../../studio/core/knobs.js";
import { encodeConfig, decodeConfig } from "../../../studio/core/shareLink.js";

const load = async () => (await findEntry("audio-fluid").load()).default;

describe("audio-fluid settings", () => {
  test("the palette is the only setting shown (no Quality, no seed)", async () => {
    const m = await load();
    expect(m.knobs.filter((k) => !k.hidden).map((k) => [k.key, k.type, k.default])).toEqual([["palette", "palette", "magma"]]);
    expect(m.knobs[0].options).toHaveLength(16); // the ten vivid palettes, then the usual six
    expect(m.random).toBe(false);
    expect(m.quality).toBeUndefined();
  });

  test("no presets, not even an Animated sweep", async () => {
    const m = await load();
    expect(m.presets).toEqual([]);
    expect(m.sweep).toBeUndefined();
  });

  test("the demonstration pulse is a hidden setting, off, that only the catalog picture turns on", async () => {
    const m = await load();
    expect(m.knobs.find((k) => k.key === "demo")).toMatchObject({ type: "toggle", default: false, hidden: true });
    expect(m.thumbnail.values).toEqual({ demo: true });
  });

  test("three actions: Microphone, Stop, Download data (no audio file)", async () => {
    const m = await load();
    expect(m.actions.map((a) => [a.id, a.label, a.key])).toEqual([
      ["mic", "Microphone", "m"],
      ["stop", "Stop", "s"],
      ["download", "Download data", "d"],
    ]);
  });

  test("the visitor-facing texts say the sound goes to this site's server, where FFTW analyses it (2026-12-13)", async () => {
    const m = await load();
    const entry = findEntry("audio-fluid");
    const { LISTENING } = await import("../../../studio/wiki/shared.js");
    const explained = LISTENING.flat().join(" ");
    for (const text of [explained, entry.summary]) {
      expect(text).toMatch(/server/);
      expect(text).toMatch(/FFTW/);
      expect(text).not.toMatch(/graphics card/);
    }
    expect(explained).toMatch(/nothing is stored there/);
    expect(explained).not.toMatch(/nothing is sent/);
  });

  test("a share link carries only the palette and restores it", async () => {
    const m = await load();
    const cfg = defaultsOf(m);
    cfg.values = { ...cfg.values, palette: "viridis" };
    const { ok, payload } = await encodeConfig(m, cfg);
    expect(ok).toBe(true);
    const { config } = await decodeConfig(m, payload);
    expect(config.values.palette).toBe("viridis");
    expect(Object.keys(config.values).sort()).toEqual(["demo", "palette"]);
  });
});
