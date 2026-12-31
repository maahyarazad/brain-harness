// The presets of Kaleidoscope custom taking turns (specs/007-kaleidoscope-random spec Story 9): which of them, and when.
// Pure: it counts steps, so a pause or a hidden tab does not count, and every run is the same. NO IMPORTS: instance.js,
// which holds the defaults, imports this file.

const STEPS_PER_S = 60;
/** How long each look is there, its fade included. */
export const STAY_S = 20;
export const FADE_S = 1.5;
/** The settings that say how the voice acts. They are the visitor's, whichever look is showing. */
export const VOICE_KEYS = ["sensitivity", "bass", "mid", "treble"];

/**
 * The presets that take turns, in the order of the list: every one with a look of its own. A look is the defaults with
 * the preset's values, without the voice settings, so a preset that only changes those ("Loud voice") has none.
 * @param {{ id: string, name: string, values: object }[]} presets
 * @param {object} defaults instance.js DEFAULTS
 * @returns {{ id: string, name: string, look: object }[]}
 */
export function turnsOf(presets, defaults) {
  const seen = new Set();
  const turns = [];
  for (const { id, name, values } of presets) {
    if (values.inTurn) continue;
    const look = { ...defaults, ...values };
    for (const key of [...VOICE_KEYS, "inTurn"]) delete look[key];
    const same = JSON.stringify(look); // the defaults come first, so the keys always have the same order
    if (seen.has(same)) continue;
    seen.add(same);
    turns.push({ id, name, look });
  }
  return turns;
}

/** Goes through `list`: `current` is showing, and while `leaving` is not null, `current` covers it by `mix` (0 to 1). */
export function createTurns(list) {
  const stay = STAY_S * STEPS_PER_S;
  const fading = FADE_S * STEPS_PER_S;
  let index = 0;
  let steps = 0; // since this look came
  let leaving = null;

  return {
    /** One step of playing time. `fade: false` makes the change a cut, and ends a fade that is going on. */
    step({ fade = true } = {}) {
      steps++;
      if (steps >= stay && list.length > 1) {
        leaving = list[index];
        index = (index + 1) % list.length;
        steps = 0;
      }
      if (!fade || steps >= fading) leaving = null;
    },
    /** Back to the first look, without a fade. */
    reset() {
      index = 0;
      steps = 0;
      leaving = null;
    },
    get current() {
      return list[index];
    },
    get leaving() {
      return leaving;
    },
    get mix() {
      if (!leaving) return 1;
      const x = steps / fading;
      return x * x * (3 - 2 * x);
    },
  };
}
