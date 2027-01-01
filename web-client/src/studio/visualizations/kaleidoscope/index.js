// The kaleidoscope as Random shows it (../random/visuals.js): without settings, and it lowers its drawing size by itself
// on slow devices, because nobody can choose a Quality there. It is not in the catalog; the entry is custom.js.
import { SOUND_ACTIONS } from "../../audio/soundDrive.js";
import { createKaleidoscope, prepareKaleidoscope } from "./create.js";

export default {
  id: "kaleidoscope",
  name: "Kaleidoscope",
  animated: true,
  random: false,
  interactive: true,
  stepsPerFrame: 1,
  actions: SOUND_ACTIONS,
  knobs: [],
  presets: [],
  prepare: prepareKaleidoscope,
  create: (canvas, config, ctx) => createKaleidoscope(canvas, config, ctx, { selfPaced: true }),
};
