// What several pages of the Wiki say, and what they read from a visualization's module, so that names, limits and
// defaults are never written twice.
import { SOUND_PATH_RATE } from "../core/wording.js";
import { paletteOptionsFor } from "../core/palettes.js";

const list = new Intl.ListFormat("en");
const labels = (module) => list.format(module.sweep.targets.map((t) => (t.view ? "the zoom" : `“${module.knobs.find((k) => k.key === t.key).label}”`)));

/** What the animated sweep of this module does. */
const sweep = (module) =>
  module.sweep.kind === "run"
    ? `Tries several values of ${labels(module)}, one after the other. Each runs to its end and stays for a moment.`
    : `Moves ${labels(module)} slowly back and forth, so you can watch what changes.`;

/** Texts by the key of the setting and the id of the preset. A page's own text comes before these. */
export const SHARED = {
  settings: {
    palette: "The colors of the picture. Viridis and Cividis are also easy to tell apart for color-blind people.",
    quality: "How finely the picture is drawn. Low draws half as many pixels in each direction, which is faster on slow computers and phones. Medium and High draw all of them.",
    sweep,
    sweepSpeed: "How fast the sweep goes. At 2 it takes half the time.",
    sensitivity: "How soft a sound may be to show. Higher values also make middling sounds count for more, which helps with quiet music or a microphone far away.",
    bass: "How strongly the low sounds act. 0 switches them off.",
    mid: "How strongly the middle sounds act. 0 switches them off.",
    treble: "How strongly the bright sounds act. 0 switches them off.",
  },
  presets: {
    sweep,
    loud: "All three ranges of sound at their strongest.",
  },
};

const SEED = {
  key: "seed",
  name: "Random seed",
  limits: "A whole number",
  text: "Where the chance in this picture starts. The same seed with the same settings always gives the same picture; Randomize picks a new one.",
};

const number = (n) => n.toLocaleString("en-US", { maximumFractionDigits: 10 });
const or = new Intl.ListFormat("en", { type: "disjunction" });

/** A setting's limits and default, as in "50 to 5,000, default 300". */
function limitsOf(knob) {
  const { type, default: start } = knob;
  if (type === "range") return `${number(knob.min)} to ${number(knob.max)}, default ${number(start)}`;
  if (type === "toggle") return `On or off, default ${start ? "on" : "off"}`;
  const nameOf = (options) => options.find((o) => o.value === start)?.label ?? start;
  if (type === "choice") return `${or.format(knob.options.map((o) => o.label))}, default ${nameOf(knob.options)}`;
  if (type === "palette") return `default ${nameOf(paletteOptionsFor(knob))}`;
  return `Text, default ${String(start).replaceAll("\n", ", ")}`;
}

const textOf = (page, kind, key, module) => {
  const text = page?.[kind]?.[key] ?? SHARED[kind][key];
  return typeof text === "function" ? text(module) : text;
};

/** Every setting of the panel, in its order: [{ key, name, limits, text }]. */
export function settingsOf(module, page) {
  const settings = module.knobs.filter((k) => !k.hidden).map((k) => ({ key: k.key, name: k.label, limits: limitsOf(k), text: textOf(page, "settings", k.key, module) }));
  return module.random ? [...settings, SEED] : settings;
}

/** Every preset: [{ id, name, text }]. */
export const presetsOf = (module, page) => module.presets.map(({ id, name }) => ({ id, name, text: textOf(page, "presets", id, module) }));

/** A page's texts for the sound version of its visualization: its own first, then those of the original. */
export const withSound = ({ settings, presets, sound }) => ({ settings: { ...settings, ...sound.settings }, presets: { ...presets, ...sound.presets } });

/** The names of `sound.moves` on a page, in their order. */
export const MOVES = [
  ["bass", "Low sounds"],
  ["mid", "Middle sounds"],
  ["treble", "Bright sounds"],
  ["quiet", "Silence"],
];

/** Keys that work in every moving picture. */
export const KEYS = "With the picture selected, Space plays and pauses, the full stop (.) goes one step further, and R starts again.";

/** The part "Listening" on the page of everything that moves with sound: [what, text]. */
export const LISTENING = [
  ["Which sounds count", "Everything that stands out from the room: music, singing, speech, clapping. The room's steady noise, such as a fan, hum or hiss, is learned in the first quarter of a second and left out. A noise that starts later is left out after about ten seconds. Very soft sounds do not count."],
  ["Low, middle and bright", "Low sounds (bass) are 20 to 250 Hz: drums, bass guitars, the hum of a deep voice. Middle sounds (mid) are 250 to 4,000 Hz: most of speech, singing and instruments. Bright sounds (treble) are 4,000 to 16,000 Hz: cymbals, hiss and the letter s."],
  ["What happens to the sound", SOUND_PATH_RATE],
  ["Buttons and keys", "Microphone (M) starts listening and Stop (S) ends it. Pause stops the picture and the listening together. With the picture selected, the letters work as keys."],
  ["The Microphone panel", "Shows what is listening, the latency (how much later the picture moves than the sound), the three levels from 0 to 1, and how many times a second the sound is analysed."],
  ["Download data", "Download data (D) saves what was analysed as a JSON file. For each of the 86 moments a second it has the time, 32 ranges from low to high, bass, mid and treble, the total power, how bright the sound was, whether a note or beat began, and whether it counted as sound."],
];
