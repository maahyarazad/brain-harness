// The module's settings, presets and share links (specs/006-sync-audio-visual/data-model.md §3.1–3.3, FR-029; task T061).
import { describe, expect, test } from "vitest";
import { findEntry } from "../../../studio/catalog.js";
import { defaultsOf, applyPreset } from "../../../studio/core/knobs.js";
import { encodeConfig, decodeConfig } from "../../../studio/core/shareLink.js";

const load = async () => (await findEntry("audio-fluid").load()).default;

describe("audio-fluid settings", () => {
  test("knobs, ranges and defaults are those of the data model, with Quality last", async () => {
    const m = await load();
    const own = m.knobs.filter((k) => !k.hidden && !k.key.startsWith("sweep"));
    const summary = own.map((k) => [k.key, k.type, k.min, k.max, k.default]);
    expect(summary).toEqual([
      ["bassPush", "range", 0, 2, 1],
      ["midSwirl", "range", 0, 2, 1],
      ["trebleSparkle", "range", 0, 2, 1],
      ["sensitivity", "choice", undefined, undefined, "auto"],
      ["smoothing", "range", 0, 0.95, 0.5],
      ["colorFrom", "choice", undefined, undefined, "brightness"],
      ["curl", "range", 0, 50, 25],
      ["velocityDissipation", "range", 0, 4, 0.6],
      ["densityDissipation", "range", 0.1, 4, 1.2],
      ["splatRadius", "range", 0.05, 1, 0.25],
      ["palette", "palette", undefined, undefined, "magma"],
      ["quality", "choice", undefined, undefined, "auto"],
    ]);
    expect(m.knobs.find((k) => k.key === "sensitivity").options.map((o) => o.value)).toEqual(["auto", "low", "medium", "high"]);
    expect(m.knobs.find((k) => k.key === "colorFrom").options.map((o) => o.value)).toEqual(["brightness", "cycle"]);
  });

  test("four named presets (Club, Ambient, Voice, Sparkle), each changing at least 3 values, plus the Animated sweep", async () => {
    const m = await load();
    const named = m.presets.filter((p) => p.name !== "Animated sweep");
    expect(named.map((p) => p.name)).toEqual(["Club", "Ambient", "Voice", "Sparkle"]);
    for (const p of named) expect(Object.keys(p.values).length).toBeGreaterThanOrEqual(3);
    expect(m.presets.some((p) => p.name === "Animated sweep")).toBe(true);
    const club = applyPreset(m, "club").values;
    expect(club.bassPush).toBe(1.6);
  });

  test("four actions: Microphone, Audio file…, Stop, Download data", async () => {
    const m = await load();
    expect(m.actions.map((a) => [a.id, a.label, a.key])).toEqual([
      ["mic", "Microphone", "m"],
      ["file", "Audio file…", "f"],
      ["stop", "Stop", "s"],
      ["download", "Download data", "d"],
    ]);
  });

  test("a share link carries only settings and seed (no audio, file name or data) and restores them exactly", async () => {
    const m = await load();
    const cfg = defaultsOf(m);
    cfg.values = { ...cfg.values, bassPush: 1.5, sensitivity: "high", colorFrom: "cycle" };
    cfg.seed = 4242;
    const { ok, payload } = await encodeConfig(m, cfg);
    expect(ok).toBe(true);
    const { config } = await decodeConfig(m, payload);
    expect(config.values).toEqual(cfg.values);
    expect(config.seed).toBe(4242);
    const keys = new Set(Object.keys(config.values));
    for (const k of keys) expect(m.knobs.some((knob) => knob.key === k)).toBe(true);
  });
});
