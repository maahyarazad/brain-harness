// "Kaleidoscope" (specs/007-kaleidoscope-random spec Story 1): a drawn-in-code likeness of kaleidoscope_sample.mp4 that
// follows the voice. It has no settings; "Kaleidoscope custom" (custom.js) is the same picture with them.
import { ACTIONS, createKaleidoscope } from "./create.js";

export default {
  id: "kaleidoscope",
  name: "Kaleidoscope",
  howItWorks:
    "A glowing kaleidoscope that turns through a nine-second cycle: a dark diamond, leaf sprigs, blossoms and rosettes in burnt orange and deep red. " +
    "Press Microphone, allow access, and speak or sing to change it, and even soft speech counts: low voices swell the centre, the middle of the voice shifts the pattern, " +
    "and bright 's' and 't' sounds add sparks. When you are quiet it eases back to its own cycle. " +
    "The sound is sent to this site's server, where the FFTW library splits it into frequencies; nothing is stored there. " +
    "The graphics card draws one small cell and mirrors fold the whole screen into it, which is how a real kaleidoscope works. " +
    "To change the picture yourself, open Kaleidoscope custom.",
  animated: true,
  random: false,
  interactive: true,
  stepsPerFrame: 1,
  actions: ACTIONS,
  knobs: [],
  presets: [],
  thumbnail: { steps: 0, quality: 0.6 },
  create: (canvas, config, ctx) => createKaleidoscope(canvas, config, ctx, { selfPaced: true }),
};
