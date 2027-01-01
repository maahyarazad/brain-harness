// What Random chooses from: every visualization with sound, at its default settings. Each is loaded when its turn comes.
// The kaleidoscope is here in a version of its own, which draws smaller by itself on slow devices (`paced`). Its shader
// takes Windows two seconds the first time, too long for the Studio's first picture (`notFirst`). The fluid is nothing but
// black without sound, so it has to wait until something listens (`needsSound`). random.test.js fails if the Studio gains
// a visualization that is missing here (specs/010-studio-library-wiki/contracts/studio-stage.md §5).
export const VISUALS = [
  { id: "audio-fluid", load: () => import("../audioFluid/index.js"), needsSound: true },
  { id: "audio-dunes", load: () => import("../audioDunes/index.js") },
  { id: "kaleidoscope", load: () => import("../kaleidoscope/index.js"), paced: true, notFirst: true },
  { id: "audio-boids", load: () => import("../boids/sound.js") },
  { id: "audio-julia", load: () => import("../julia/sound.js") },
  { id: "audio-gray-scott", load: () => import("../grayScott/sound.js") },
  { id: "audio-game-of-life", load: () => import("../life/sound.js") },
  { id: "audio-lorenz", load: () => import("../lorenz/sound.js") },
  { id: "audio-times-table", load: () => import("../timesTable/sound.js") },
  { id: "audio-phyllotaxis", load: () => import("../phyllotaxis/sound.js") },
];

/** Side by side on the catalog's picture. */
export const ON_THE_PICTURE = ["audio-fluid", "audio-julia", "kaleidoscope", "audio-boids"];
