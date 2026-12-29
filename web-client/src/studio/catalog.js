// Metadata for every visualization. Modules are loaded lazily with import().
import { withSweep } from "./core/sweep.js";
import { withQuality } from "./core/quality.js";

export const CATEGORIES = [
  // First, above "Simulation and emergence" (specs/006-sync-audio-visual FR-013).
  { id: "sync-audio-visual", name: "Sync Audio Visual" },
  { id: "simulation", name: "Simulation and emergence" },
  { id: "number-patterns", name: "Number patterns" },
  { id: "fractals", name: "Fractals" },
  { id: "geometry-dynamics", name: "Geometry and dynamics" },
  { id: "algorithms", name: "Algorithm visualizations" },
];

// Every load adds the shell's sweep knobs and preset (core/sweep.js) and, for modules that
// declare what Low, Medium and High mean for them, the Quality knob (core/quality.js), so the
// viewer, file import and share links all validate against the same knob list.
const e = (id, name, category, glyph, summary, load) => ({
  id, name, category, glyph, summary,
  load: () => load().then((mod) => ({ ...mod, default: withQuality(withSweep(mod.default)) })),
});

export const CATALOG = [
  e("audio-fluid", "Audio-reactive fluid", "sync-audio-visual", "♫", "Speak or sing into your microphone: the server analyses your voice with FFTW and the fluid moves with it.", () => import("./visualizations/audioFluid/index.js")),
  e("audio-dunes", "Audio-reactive dunes", "sync-audio-visual", "∽", "Speak or sing into your microphone: your voice, analysed on the server with FFTW, moves the sand of dark, steadily passing dunes: bass the big grains, treble the fine ones.", () => import("./visualizations/audioDunes/index.js")),
  e("kaleidoscope", "Kaleidoscope", "sync-audio-visual", "❖", "A glowing mirrored pattern of diamonds, sprigs and rosettes that follows your voice.", () => import("./visualizations/kaleidoscope/index.js")),
  e("kaleidoscope-custom", "Kaleidoscope custom", "sync-audio-visual", "✥", "The kaleidoscope with its settings opened up: mirrors, zoom, spin, colours and how strongly your voice acts.", () => import("./visualizations/kaleidoscope/custom.js")),
  e("audio-random", "Random", "sync-audio-visual", "⚄", "The fluid, the dunes and the kaleidoscope take turns, changing at random every 3 to 5 minutes.", () => import("./visualizations/random/index.js")),
  e("collatz-coral", "Collatz coral", "number-patterns", "⟲", "Trace each number's Collatz path back from 1, bending one way on even steps and the other on odd steps.", () => import("./visualizations/collatz/index.js")),
  e("ulam-spiral", "Ulam spiral", "number-patterns", "▦", "Write the integers in a spiral and mark the primes. Unexplained diagonal lines appear.", () => import("./visualizations/ulam/index.js")),
  e("recaman", "Recamán's sequence", "number-patterns", "◠", "Go back n if you can, otherwise forward n. Drawn as arcs it looks like nested rainbows.", () => import("./visualizations/recaman/index.js")),
  e("times-table", "Times-table circle", "number-patterns", "◎", "Connect point k to k × m mod N around a circle. Cardioids and flowers appear.", () => import("./visualizations/timesTable/index.js")),
  e("pascal-mod", "Pascal's triangle mod n", "number-patterns", "△", "Color each entry of Pascal's triangle by its remainder. Mod 2 gives the Sierpiński triangle.", () => import("./visualizations/pascalMod/index.js")),
  e("mandelbrot", "Mandelbrot set", "fractals", "✺", "Repeat z → z² + c and color each point c by how fast it escapes.", () => import("./visualizations/mandelbrot/index.js")),
  e("julia", "Julia set", "fractals", "❋", "The same rule with c fixed, coloring each starting point z by how fast it escapes.", () => import("./visualizations/julia/index.js")),
  e("chaos-game", "Chaos game", "fractals", "⁂", "Jump a fraction of the way toward a random corner, again and again.", () => import("./visualizations/chaosGame/index.js")),
  e("l-system", "L-system", "fractals", "⚘", "Rewrite a string with simple rules, then draw it with turtle graphics.", () => import("./visualizations/lsystem/index.js")),
  e("barnsley-fern", "Barnsley fern", "fractals", "❦", "Pick one of four affine transforms at random, apply it, repeat. A fern appears.", () => import("./visualizations/barnsley/index.js")),
  e("game-of-life", "Game of Life", "simulation", "▣", "Grid cells live or die by how many neighbors they have.", () => import("./visualizations/life/index.js")),
  e("elementary-ca", "Elementary cellular automaton", "simulation", "▤", "A row of cells where each next row follows from 3-cell neighborhoods. Rule 30, Rule 110…", () => import("./visualizations/elementaryCA/index.js")),
  e("gray-scott", "Reaction–diffusion", "simulation", "◍", "Two simulated chemicals react and spread into stripes, spots and coral (Gray–Scott).", () => import("./visualizations/grayScott/index.js")),
  e("boids", "Boids", "simulation", "➤", "Separation, alignment and cohesion produce a realistic flock.", () => import("./visualizations/boids/index.js")),
  e("langtons-ant", "Langton's ant", "simulation", "✳", "An ant turns by the color of its cell. After chaos, it builds a highway.", () => import("./visualizations/langton/index.js")),
  e("dla", "Diffusion-limited aggregation", "simulation", "❄", "Random walkers stick when they touch the cluster, growing frost and lightning shapes.", () => import("./visualizations/dla/index.js")),
  e("fluid-simulation", "Fluid simulation", "simulation", "≋", "Drag to stir colored ink through a fluid. A simplified Navier–Stokes simulation that runs on your graphics card.", () => import("./visualizations/fluid/index.js")),
  e("lorenz", "Lorenz attractor", "geometry-dynamics", "∞", "A 3-D butterfly traced by a chaotic weather model. Two close starts drift apart.", () => import("./visualizations/lorenz/index.js")),
  e("double-pendulum", "Double pendulum", "geometry-dynamics", "⚲", "Two linked pendulums swing chaotically and trace wild paths.", () => import("./visualizations/doublePendulum/index.js")),
  e("voronoi", "Voronoi and Delaunay", "geometry-dynamics", "⬡", "Split the plane by nearest seed point, and connect neighboring seeds.", () => import("./visualizations/voronoi/index.js")),
  e("fourier-epicycles", "Fourier epicycles", "geometry-dynamics", "◴", "Chains of rotating circles redraw an outline. More circles, sharper drawing.", () => import("./visualizations/fourier/index.js")),
  e("phyllotaxis", "Phyllotaxis", "geometry-dynamics", "✿", "Place each point at a fixed angle from the last. At the golden angle, a sunflower.", () => import("./visualizations/phyllotaxis/index.js")),
  e("sorting", "Sorting algorithms", "algorithms", "▁▃▅", "Watch bubble, insertion, selection, quick, merge and heap sort rearrange an array.", () => import("./visualizations/sorting/index.js")),
  e("maze", "Maze generation and pathfinding", "algorithms", "⌗", "Build a maze with DFS, Prim's or Wilson's algorithm, then solve it with A*, Dijkstra or BFS.", () => import("./visualizations/maze/index.js")),
];

export function findEntry(id) {
  return CATALOG.find((x) => x.id === id) ?? null;
}
