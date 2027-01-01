// How fine the pictures of a fractal are that changes with every frame (escapeView.js, `live`): as sharp as the graphics
// card can draw in time. Each factor is the side of one sample in canvas pixels.
export const FACTORS = [1, 1.25, 1.6, 2, 2.5, 3.2];
const START = 3;
/** Late pictures add 1, the others take away this much: more than one in ten being late makes the pictures coarser. */
const FORGIVE = 0.1;
const TOO_LATE = 3;
/** Pictures in time before a finer step is tried: quickly at first, and ever more seldom once one was too much. */
const FIRST_WAIT = 15;
const WAIT = 300;
const MAX_WAIT = 4800;

export function createPace() {
  let at = START;
  let late = 0;
  let inTime = 0;
  let wait = FIRST_WAIT;
  return {
    get factor() {
      return FACTORS[at];
    },
    /** A picture was finished when the next one was due. */
    good() {
      late = Math.max(0, late - FORGIVE);
      if (++inTime < wait) return;
      inTime = 0;
      if (at > 0) at--;
    },
    /** It was not. */
    late() {
      if (++late < TOO_LATE) return;
      late = inTime = 0;
      wait = wait < WAIT ? WAIT : Math.min(MAX_WAIT, wait * 2);
      if (at < FACTORS.length - 1) at++;
    },
  };
}
