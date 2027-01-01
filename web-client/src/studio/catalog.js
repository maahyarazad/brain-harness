// Metadata for every visualization. Modules are loaded lazily with import().
import { withSweep } from "./core/sweep.js";
import { withQuality } from "./core/quality.js";
import { DUNES_SUMMARY, FLUID_SUMMARY } from "./core/wording.js";

/** The category that is the Studio. Every other one is part of the Library. */
export const SOUND_CATEGORY = "sync-audio-visual";

export const CATEGORIES = [
  // First, above "Simulation and emergence" (specs/006-sync-audio-visual FR-013).
  { id: SOUND_CATEGORY, name: "Sync Audio Visual" },
  { id: "simulation", name: "Simulation and emergence" },
  { id: "number-patterns", name: "Number patterns" },
  { id: "fractals", name: "Fractals" },
  { id: "geometry-dynamics", name: "Geometry and dynamics" },
  { id: "algorithms", name: "Algorithm visualizations" },
];

// Every load adds the shell's sweep knobs and preset (core/sweep.js) and, for modules that
// declare what Low, Medium and High mean for them, the Quality knob (core/quality.js), so the
// viewer, file import and share links all validate against the same knob list.
// `controls`: one line on how to play with an interactive one, shown under its picture. The Wiki (wiki/) says more.
// `original`: for a sound version (visualizations/soundVersion/), the entry it is made from, whose Wiki page explains it.
const e = (id, name, category, glyph, summary, load, { controls, original } = {}) => ({
  id, name, category, glyph, summary, controls, original,
  load: () => load().then((mod) => ({ ...mod, default: withQuality(withSweep(mod.default)) })),
});

export const CATALOG = [
  // With sound, in the order of the Studio.
  e("audio-random", "Random", "sync-audio-visual", "⚄", "The fluid, the dunes and the kaleidoscope take turns, changing at random every 3 to 5 minutes.", () => import("./visualizations/random/index.js"), { controls: "Press Microphone once and play music, sing or speak. It keeps listening when the picture changes." }),
  e("audio-fluid", "Audio-reactive fluid", "sync-audio-visual", "♫", FLUID_SUMMARY, () => import("./visualizations/audioFluid/index.js"), { controls: "Press Microphone and play music, sing or speak. Drag over the picture to stir the fluid." }),
  e("audio-dunes", "Audio-reactive dunes", "sync-audio-visual", "∽", DUNES_SUMMARY, () => import("./visualizations/audioDunes/index.js"), { controls: "Press Microphone and play music, sing or speak." }),
  e("kaleidoscope-custom", "Kaleidoscope", "sync-audio-visual", "❖", "A glowing mirrored pattern that moves with sounds and music, with settings for its mirrors, zoom, spin and colours.", () => import("./visualizations/kaleidoscope/custom.js"), { controls: "Press Microphone and play music, sing or speak." }),
  // The seven sound versions. The originals are in the Library, unchanged.
  e("audio-boids", "Boids", "sync-audio-visual", "➤", "A flock that lives with the music: beats scare it, a tune draws it together, bright sounds make it faster. Your pointer leads it.", () => import("./visualizations/boids/sound.js"), { original: "boids", controls: "Move over the picture to attract the flock, hold Shift to scare it. Press Microphone and play music." }),
  e("audio-julia", "Julia set", "sync-audio-visual", "❋", "A fractal on a journey through its shapes. Low sounds fill them out, a tune speeds them up, bright sounds make them tremble.", () => import("./visualizations/julia/sound.js"), { original: "julia", controls: "Press Microphone and play music, sing or speak. Drag to move, scroll or pinch to zoom." }),
  e("audio-gray-scott", "Reaction–diffusion", "sync-audio-visual", "◍", "Two chemicals grow patterns to music. Beats drop new spots, a tune draws stripes, bright sounds sprinkle specks.", () => import("./visualizations/grayScott/sound.js"), { original: "gray-scott", controls: "Press Microphone and play music, sing or speak. Drag over the picture to add more yourself." }),
  e("audio-game-of-life", "Game of Life", "sync-audio-visual", "▣", "Life at the speed of the music. Beats add cells, bright sounds send gliders, and a tune makes the generations run.", () => import("./visualizations/life/sound.js"), { original: "game-of-life", controls: "Press Microphone and play music, sing or speak. Click or drag to draw cells, press C to clear the grid." }),
  e("audio-lorenz", "Lorenz attractor", "sync-audio-visual", "∞", "The butterfly of chaos. It widens its wings with low sounds, turns with the tune, and runs faster with bright sounds.", () => import("./visualizations/lorenz/sound.js"), { original: "lorenz", controls: "Press Microphone and play music, sing or speak. Drag to turn the shape." }),
  e("audio-times-table", "Times-table circle", "sync-audio-visual", "◎", "A times table that grows with the tune, jumps ahead on every beat, and lights up with bright sounds.", () => import("./visualizations/timesTable/sound.js"), { original: "times-table", controls: "Press Microphone and play music, sing or speak." }),
  e("audio-phyllotaxis", "Phyllotaxis", "sync-audio-visual", "✿", "A sunflower that hears. Its dots swell with low sounds, its spirals turn with the tune, and its edge lights up with bright sounds.", () => import("./visualizations/phyllotaxis/sound.js"), { original: "phyllotaxis", controls: "Press Microphone and play music, sing or speak." }),
  e("collatz-coral", "Collatz coral", "number-patterns", "⟲", "Trace each number's Collatz path back from 1, bending one way on even steps and the other on odd steps.", () => import("./visualizations/collatz/index.js")),
  e("ulam-spiral", "Ulam spiral", "number-patterns", "▦", "Write the integers in a spiral and mark the primes. Unexplained diagonal lines appear.", () => import("./visualizations/ulam/index.js"), { controls: "Move over the picture to see which number is there." }),
  e("recaman", "Recamán's sequence", "number-patterns", "◠", "Go back n if you can, otherwise forward n. Drawn as arcs it looks like nested rainbows.", () => import("./visualizations/recaman/index.js")),
  e("times-table", "Times-table circle", "number-patterns", "◎", "Connect point k to k × m mod N around a circle. Cardioids and flowers appear.", () => import("./visualizations/timesTable/index.js")),
  e("pascal-mod", "Pascal's triangle mod n", "number-patterns", "△", "Color each entry of Pascal's triangle by its remainder. Mod 2 gives the Sierpiński triangle.", () => import("./visualizations/pascalMod/index.js")),
  e("mandelbrot", "Mandelbrot set", "fractals", "✺", "Repeat z → z² + c and color each point c by how fast it escapes.", () => import("./visualizations/mandelbrot/index.js"), { controls: "Drag to move, scroll or pinch to zoom. Shift+click a point to open its Julia set." }),
  e("julia", "Julia set", "fractals", "❋", "The same rule with c fixed, coloring each starting point z by how fast it escapes.", () => import("./visualizations/julia/index.js"), { controls: "Drag to move, scroll or pinch to zoom." }),
  e("chaos-game", "Chaos game", "fractals", "⁂", "Jump a fraction of the way toward a random corner, again and again.", () => import("./visualizations/chaosGame/index.js")),
  e("l-system", "L-system", "fractals", "⚘", "Rewrite a string with simple rules, then draw it with turtle graphics.", () => import("./visualizations/lsystem/index.js")),
  e("barnsley-fern", "Barnsley fern", "fractals", "❦", "Pick one of four affine transforms at random, apply it, repeat. A fern appears.", () => import("./visualizations/barnsley/index.js")),
  e("game-of-life", "Game of Life", "simulation", "▣", "Grid cells live or die by how many neighbors they have.", () => import("./visualizations/life/index.js"), { controls: "Click or drag to draw cells. Press C to clear the grid." }),
  e("elementary-ca", "Elementary cellular automaton", "simulation", "▤", "A row of cells where each next row follows from 3-cell neighborhoods. Rule 30, Rule 110…", () => import("./visualizations/elementaryCA/index.js")),
  e("gray-scott", "Reaction–diffusion", "simulation", "◍", "Two simulated chemicals react and spread into stripes, spots and coral (Gray–Scott).", () => import("./visualizations/grayScott/index.js"), { controls: "Drag over the picture to add more of the second chemical." }),
  e("boids", "Boids", "simulation", "➤", "Separation, alignment and cohesion produce a realistic flock.", () => import("./visualizations/boids/index.js"), { controls: "Move over the picture to attract the flock. Hold Shift to scare it." }),
  e("langtons-ant", "Langton's ant", "simulation", "✳", "An ant turns by the color of its cell. After chaos, it builds a highway.", () => import("./visualizations/langton/index.js")),
  e("dla", "Diffusion-limited aggregation", "simulation", "❄", "Random walkers stick when they touch the cluster, growing frost and lightning shapes.", () => import("./visualizations/dla/index.js")),
  e("fluid-simulation", "Fluid simulation", "simulation", "≋", "Drag to stir colored ink through a fluid. A simplified Navier–Stokes simulation that runs on your graphics card.", () => import("./visualizations/fluid/index.js"), { controls: "Drag to push the fluid and add ink. A faster drag pushes harder." }),
  e("lorenz", "Lorenz attractor", "geometry-dynamics", "∞", "A 3-D butterfly traced by a chaotic weather model. Two close starts drift apart.", () => import("./visualizations/lorenz/index.js"), { controls: "Drag to turn the shape." }),
  e("double-pendulum", "Double pendulum", "geometry-dynamics", "⚲", "Two linked pendulums swing chaotically and trace wild paths.", () => import("./visualizations/doublePendulum/index.js"), { controls: "Drag either weight to choose where it starts." }),
  e("voronoi", "Voronoi and Delaunay", "geometry-dynamics", "⬡", "Split the plane by nearest seed point, and connect neighboring seeds.", () => import("./visualizations/voronoi/index.js"), { controls: "Click to add a point, drag to move it, right-click to remove it." }),
  e("fourier-epicycles", "Fourier epicycles", "geometry-dynamics", "◴", "Chains of rotating circles redraw an outline. More circles, sharper drawing.", () => import("./visualizations/fourier/index.js"), { controls: "Choose “Your drawing” under Outline, then draw a closed line on the picture." }),
  e("phyllotaxis", "Phyllotaxis", "geometry-dynamics", "✿", "Place each point at a fixed angle from the last. At the golden angle, a sunflower.", () => import("./visualizations/phyllotaxis/index.js")),
  e("sorting", "Sorting algorithms", "algorithms", "▁▃▅", "Watch bubble, insertion, selection, quick, merge and heap sort rearrange an array.", () => import("./visualizations/sorting/index.js")),
  e("maze", "Maze generation and pathfinding", "algorithms", "⌗", "Build a maze with DFS, Prim's or Wilson's algorithm, then solve it with A*, Dijkstra or BFS.", () => import("./visualizations/maze/index.js"), { controls: "Click a wall to remove it, or a gap to close it. Drag the start or the goal." }),
];

/** With sound, around the one canvas of /studio, and without, in the Library (core/addresses.js). */
export const STUDIO = CATALOG.filter((x) => x.category === SOUND_CATEGORY);
export const LIBRARY = CATALOG.filter((x) => x.category !== SOUND_CATEGORY);

/** Ids of entries that became part of another one. Links, saved visualizations and exported files still carry them. */
export const MOVED = new Map([["kaleidoscope", "kaleidoscope-custom"]]);

export function findEntry(id) {
  const now = MOVED.get(id) ?? id;
  return CATALOG.find((x) => x.id === now) ?? null;
}
