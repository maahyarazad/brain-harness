// What Random chooses from: the Sync Audio Visual visualizations with fixed settings. "Kaleidoscope custom" is left out,
// because at its defaults it is the Kaleidoscope. random.test.js fails if the section gains a visualization that is
// missing here (specs/007-kaleidoscope-random FR-009).
import audioFluid from "../audioFluid/index.js";
import audioDunes from "../audioDunes/index.js";
import kaleidoscope from "../kaleidoscope/index.js";

export const VISUALS = [audioFluid, audioDunes, kaleidoscope];
