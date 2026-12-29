// The vivid palettes offered by the audio-reactive fluid (specs/006-sync-audio-visual).
import { describe, expect, test } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { paletteLut, VIVID_PALETTE_OPTIONS, PALETTE_OPTIONS, paletteOptionsFor } from "../../../studio/core/palettes.js";
import { validateValue } from "../../../studio/core/knobs.js";
import { findEntry } from "../../../studio/catalog.js";
import PaletteKnob from "../../../studio/components/knobs/PaletteKnob.jsx";

const rgb = (lut, i) => `#${[0, 1, 2].map((c) => lut[i * 3 + c].toString(16).padStart(2, "0")).join("")}`.toUpperCase();
const FIVE = {
  "electric-neon": ["#FF006E", "#FB5607", "#FFBE0B", "#8338EC", "#3A86FF"],
  "tropical-paradise": ["#00F5D4", "#00BBF9", "#F15BB5", "#FEE440", "#9B5DE5"],
  "sunset-explosion": ["#FF4800", "#FF7900", "#FF9E00", "#FF006E", "#8338EC"],
  cyberpunk: ["#F72585", "#B5179E", "#7209B7", "#3A0CA3", "#4CC9F0"],
  "candy-pop": ["#FF70A6", "#FF9770", "#FFD670", "#E9FF70", "#70D6FF"],
  mediterranean: ["#0077B6", "#00B4D8", "#90E0EF", "#F4A261", "#E76F51"],
  "acid-lime": ["#D9ED00", "#A7C957", "#6A994E", "#386641", "#FF5D00"],
  "vibrant-luxury": ["#240046", "#5A189A", "#9D4EDD", "#FF6D00", "#FFBA08"],
  "fresh-organic": ["#386641", "#6A994E", "#A7C957", "#F2E8CF", "#BC4749"],
  "digital-future": ["#00F0FF", "#00D084", "#7B2CFF", "#FF2E63", "#171738"],
};

describe("vivid palettes", () => {
  test("ten, with these names, in this order", () => {
    expect(VIVID_PALETTE_OPTIONS.map((o) => o.label)).toEqual([
      "Electric Neon", "Tropical Paradise", "Sunset Explosion", "Cyberpunk", "Candy Pop",
      "Mediterranean", "Acid & Lime", "Vibrant Luxury", "Fresh & Organic", "Digital Future",
    ]);
  });

  test.each(Object.entries(FIVE))("%s runs through its five colours (first at 0, last at 1)", (name, colours) => {
    const lut = paletteLut(name);
    expect(rgb(lut, 0)).toBe(colours[0]);
    expect(rgb(lut, 255)).toBe(colours[4]);
    // the middle colour sits exactly half way (255 × 2/4 is between entries 127 and 128: check both neighbours are close)
    const mid = parseInt(colours[2].slice(1), 16);
    const at = (i) => (lut[i * 3] << 16) | (lut[i * 3 + 1] << 8) | lut[i * 3 + 2];
    const near = (a, b) => [16, 8, 0].every((s) => Math.abs(((a >> s) & 255) - ((b >> s) & 255)) <= 4);
    expect(near(at(127), mid) || near(at(128), mid)).toBe(true);
  });

  test("only the audio-reactive fluid offers them; every other palette setting keeps the usual six", async () => {
    const audio = (await findEntry("audio-fluid").load()).default.knobs.find((k) => k.type === "palette");
    expect(paletteOptionsFor(audio).map((o) => o.value)).toEqual([...VIVID_PALETTE_OPTIONS, ...PALETTE_OPTIONS].map((o) => o.value));
    expect(validateValue(audio, "cyberpunk")).toMatchObject({ value: "cyberpunk", replaced: false });
    expect(validateValue(audio, "magma")).toMatchObject({ value: "magma", replaced: false });
    const mandelbrot = (await findEntry("mandelbrot").load()).default.knobs.find((k) => k.type === "palette");
    expect(paletteOptionsFor(mandelbrot)).toBe(PALETTE_OPTIONS);
    expect(validateValue(mandelbrot, "cyberpunk").replaced).toBe(true);
  });

  test("the Palette dropdown lists the knob's own options", async () => {
    const audio = (await findEntry("audio-fluid").load()).default.knobs.find((k) => k.type === "palette");
    render(<PaletteKnob knob={audio} value="electric-neon" onChange={() => {}} />);
    const options = within(screen.getByLabelText("Palette")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toHaveLength(16);
    expect(options.slice(0, 2)).toEqual(["Electric Neon", "Tropical Paradise"]);
    expect(options).toContain("Magma");
  });
});
