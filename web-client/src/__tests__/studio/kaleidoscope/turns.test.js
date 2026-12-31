// The presets of Kaleidoscope custom that take turns (specs/007-kaleidoscope-random Story 9), without a picture.
import { describe, expect, test } from "vitest";
import { createTurns, FADE_S, STAY_S, turnsOf, VOICE_KEYS } from "../../../studio/visualizations/kaleidoscope/turns.js";
import { DEFAULTS } from "../../../studio/visualizations/kaleidoscope/instance.js";
import custom from "../../../studio/visualizations/kaleidoscope/custom.js";

const names = (list) => list.map((t) => t.name);
const NAMES = ["Original", "Snowflake", "Mandala", "Neon", "Carpet"];
const STAY = STAY_S * 60;
const FADE = FADE_S * 60;

describe("which presets take turns", () => {
  test("every preset with a look of its own, in the order of the list", () => {
    expect(names(turnsOf(custom.presets, DEFAULTS))).toEqual(NAMES);
  });

  test("a preset added later joins by itself, unless it only sets the voice or is the one that takes turns", () => {
    const more = [
      ...custom.presets,
      { id: "near", name: "Near", values: { zoom: 2 } },
      { id: "hiss", name: "Hiss", values: { treble: 2 } },
      { id: "again", name: "Again", values: { inTurn: true, zoom: 3 } },
    ];
    expect(names(turnsOf(more, DEFAULTS))).toEqual([...NAMES, "Near"]);
  });

  test("a look is the defaults with the preset's values, and nothing about the voice", () => {
    for (const { id, look } of turnsOf(custom.presets, DEFAULTS)) {
      const wanted = { ...DEFAULTS, ...custom.presets.find((p) => p.id === id).values };
      for (const key of [...VOICE_KEYS, "inTurn"]) delete wanted[key];
      expect(look, id).toEqual(wanted);
    }
  });
});

describe("taking turns", () => {
  const list = turnsOf(custom.presets, DEFAULTS);
  const run = (turns, steps, options) => {
    for (let i = 0; i < steps; i++) turns.step(options);
  };

  test("a look stays 20 seconds, then the next one fades in within 1.5", () => {
    expect([STAY, FADE]).toEqual([1200, 90]);
    const turns = createTurns(list);
    expect(turns).toMatchObject({ current: list[0], leaving: null, mix: 1 });
    run(turns, STAY - 1);
    expect(turns).toMatchObject({ current: list[0], leaving: null });
    turns.step();
    expect(turns).toMatchObject({ current: list[1], leaving: list[0], mix: 0 });
    let before = 0;
    for (let i = 1; i < FADE; i++) {
      turns.step();
      expect(turns.mix).toBeGreaterThan(before);
      expect(turns.mix).toBeLessThan(1);
      before = turns.mix;
    }
    turns.step();
    expect(turns).toMatchObject({ current: list[1], leaving: null, mix: 1 });
  });

  test("after the last look the first one comes again", () => {
    const turns = createTurns(list);
    const seen = [turns.current.name];
    for (let i = 0; i < STAY * list.length; i++) {
      turns.step();
      if (turns.current.name !== seen.at(-1)) seen.push(turns.current.name);
    }
    expect(seen).toEqual([...NAMES, NAMES[0]]);
  });

  test("without a fade the change is a cut, also when the device becomes slow in the middle of one", () => {
    const turns = createTurns(list);
    run(turns, STAY, { fade: false });
    expect(turns).toMatchObject({ current: list[1], leaving: null, mix: 1 });
    run(turns, STAY + 10);
    expect(turns.leaving).toBe(list[1]);
    turns.step({ fade: false });
    expect(turns).toMatchObject({ current: list[2], leaving: null, mix: 1 });
  });

  test("reset() starts from the first look", () => {
    const turns = createTurns(list);
    run(turns, STAY + 10);
    turns.reset();
    expect(turns).toMatchObject({ current: list[0], leaving: null, mix: 1 });
    run(turns, STAY - 1);
    expect(turns.current).toBe(list[0]);
  });

  test("a single look never changes", () => {
    const turns = createTurns(list.slice(0, 1));
    run(turns, STAY * 2 + 5);
    expect(turns).toMatchObject({ current: list[0], leaving: null, mix: 1 });
  });
});
