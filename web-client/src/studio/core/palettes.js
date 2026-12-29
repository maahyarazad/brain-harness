// Color palettes as 256-entry RGB lookup tables.

const STOPS = {
  viridis: ["#440154", "#482878", "#3e4989", "#31688e", "#26828e", "#1f9e89", "#35b779", "#6ece58", "#b5de2b", "#fde725"],
  magma: ["#000004", "#180f3d", "#440f76", "#721f81", "#9e2f7f", "#cd4071", "#f1605d", "#fd9668", "#feca8d", "#fcfdbf"],
  cividis: ["#00224e", "#123570", "#3b496c", "#575d6d", "#707173", "#8a8779", "#a69d75", "#c4b56c", "#e4cf5b", "#fee838"],
  twilight: ["#e2d9e2", "#9ebbc9", "#6785be", "#5e43a5", "#421e4f", "#541e3a", "#9a3b3b", "#c6775f", "#d9b7a6", "#e2d9e2"],
  fire: ["#000000", "#2b0000", "#6b0000", "#b31b00", "#e85d04", "#f48c06", "#faa307", "#ffd166", "#fff3b0", "#ffffff"],
  grayscale: ["#000000", "#ffffff"],
  // Vivid five-colour palettes, offered by the audio-reactive fluid (specs/006-sync-audio-visual).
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
  // The audio-reactive dunes' own palettes (specs/007-kaleidoscope-random, FR-014), always dark. The dunes sample them
  // at fixed positions: sky 0.05 → 0.55, haze 0.45, shadow 0.15 and lit sand 0.70 are all near black to deep slate;
  // only the last stop, which the dust uses (0.95), is lighter. Offered by the dunes only (DARK_DUNE_OPTIONS).
  dusk: ["#05070F", "#0A0D1C", "#12162B", "#1B2038", "#262A42", "#3A3A4C", "#B9A48C"],
  midnight: ["#03050C", "#060B1A", "#0B142A", "#11203B", "#18304F", "#264058", "#9DB2C4"],
  charcoal: ["#060606", "#0C0C0D", "#141415", "#1E1E20", "#2A2A2C", "#3A3A3C", "#B4B2AE"],
  umber: ["#080504", "#120B08", "#1E130D", "#2C1D14", "#3B281C", "#4D3728", "#C2A283"],
  // The kaleidoscope's own palette (specs/007-kaleidoscope-random): near-black maroon, dusty purple, deep red, burnt orange
  // and cream, taken from the sample video. Its shader picks colours by position. Offered by the kaleidoscope only.
  ember: ["#1b0209", "#2a040d", "#451019", "#54213a", "#5d1c2b", "#8a1a18", "#a8241a", "#b9381a", "#c4501f", "#d9713a", "#efe0c4"],
};

export const PALETTE_OPTIONS = [
  { value: "viridis", label: "Viridis (color-blind safe)" },
  { value: "cividis", label: "Cividis (color-blind safe)" },
  { value: "magma", label: "Magma" },
  { value: "twilight", label: "Twilight (cyclic)" },
  { value: "fire", label: "Fire" },
  { value: "grayscale", label: "Grayscale" },
];

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const cache = new Map();

/** Uint8ClampedArray of 256 × [r, g, b]. */
export function paletteLut(name) {
  if (cache.has(name)) return cache.get(name);
  const stops = (STOPS[name] ?? STOPS.viridis).map(hexToRgb);
  const lut = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = (i / 255) * (stops.length - 1);
    const k = Math.min(Math.floor(t), stops.length - 2);
    const f = t - k;
    for (let c = 0; c < 3; c++) {
      lut[i * 3 + c] = stops[k][c] + (stops[k + 1][c] - stops[k][c]) * f;
    }
  }
  cache.set(name, lut);
  return lut;
}

/** CSS color for t in [0, 1]. */
export function paletteColor(name, t, alpha = 1) {
  const lut = paletteLut(name);
  const i = Math.max(0, Math.min(255, Math.round(t * 255))) * 3;
  return alpha >= 1
    ? `rgb(${lut[i]},${lut[i + 1]},${lut[i + 2]})`
    : `rgba(${lut[i]},${lut[i + 1]},${lut[i + 2]},${alpha})`;
}

export function paletteKnob(key = "palette", defaultValue = "viridis", extra = {}) {
  return { key, label: "Palette", type: "palette", default: defaultValue, ...extra };
}

export const PALETTE_NAMES = PALETTE_OPTIONS.map((o) => o.value);

/**
 * The vivid palettes (a palette knob can offer them with `options`). Each is five colours with no dark end to
 * skip, so a module may use their whole range.
 */
export const VIVID_PALETTE_OPTIONS = [
  { value: "electric-neon", label: "Electric Neon" },
  { value: "tropical-paradise", label: "Tropical Paradise" },
  { value: "sunset-explosion", label: "Sunset Explosion" },
  { value: "cyberpunk", label: "Cyberpunk" },
  { value: "candy-pop", label: "Candy Pop" },
  { value: "mediterranean", label: "Mediterranean" },
  { value: "acid-lime", label: "Acid & Lime" },
  { value: "vibrant-luxury", label: "Vibrant Luxury" },
  { value: "fresh-organic", label: "Fresh & Organic" },
  { value: "digital-future", label: "Digital Future" },
];
export const VIVID_PALETTES = new Set(VIVID_PALETTE_OPTIONS.map((o) => o.value));

/** The dunes' dark palettes, offered by the audio-reactive dunes only (not in PALETTE_OPTIONS or VIVID_PALETTE_OPTIONS). */
export const DARK_DUNE_OPTIONS = [
  { value: "dusk", label: "Dusk" },
  { value: "midnight", label: "Midnight" },
  { value: "charcoal", label: "Charcoal" },
  { value: "umber", label: "Umber" },
];

/** The kaleidoscope's palette, offered first by Kaleidoscope custom only. */
export const EMBER_OPTION = { value: "ember", label: "Ember (original)" };

/** The palettes a palette knob offers: its own `options`, or the shared list. */
export const paletteOptionsFor = (knob) => knob?.options ?? PALETTE_OPTIONS;
