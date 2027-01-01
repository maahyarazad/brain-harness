// What Random chooses from: the Sync Audio Visual visualizations with fixed settings. The kaleidoscope is
// here in a version of its own, which draws smaller by itself on slow devices. random.test.js fails if the section
// gains a visualization that is missing here (specs/007-kaleidoscope-random FR-009).
import audioFluid from "../audioFluid/index.js";
import audioDunes from "../audioDunes/index.js";
import kaleidoscope from "../kaleidoscope/index.js";

export const VISUALS = [audioFluid, audioDunes, kaleidoscope];
