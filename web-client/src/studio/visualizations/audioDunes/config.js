// The audio-reactive dunes' numbers: the single source of truth (specs/006-sync-audio-visual/contracts/
// audio-dunes-module.md §4; the blueprint dunes-glsl-architecture.pdf §7, §9). The shaders get them from
// glslConstants(), "generated from config.js, so JavaScript and GLSL can never disagree" (BP §3.2), and camera.js,
// reference.js and motes.js import the same values. Values marked "tuned" were set by eye against BP Figures 3c and 4.

const DEG = Math.PI / 180;
const TAU = 2 * Math.PI;

/** Depth steps per screen column (BP §3.2). */
export const STEPS = 220;
/** Nearest and farthest depth steps; the steps are evenly spaced in inverse depth (BP §4). */
export const Z_NEAR = 1.1;
export const Z_FAR = 85;

// The terrain: four sine waves (BP §3.2, §4). Amplitudes from the blueprint; directions and wavelengths tuned.
export const W_AMP = Object.freeze([1.15, 0.8, 0.3, 0.14]);
/**
 * Directions in degrees, measured from the flight direction (+z) toward +x: 0° runs along the flight, so its crests
 * lie across the view and the camera flies over them, as in BP Fig. 3c (tuned). The main wave is turned 15°: at
 * exactly 0° it is constant across each far depth step, whose rows (about 30 units apart in depth there) then make
 * the far horizon a row of flat-topped mesas.
 */
export const W_DIR = Object.freeze([15, 37, -61, 113]);
/** Wavelengths in world units (tuned). */
export const W_LEN = Object.freeze([22, 13, 6.5, 3.1]);
/** Wavenumber × direction, in double precision: phase_i = W_KX_i·x + W_KZ_i·z. The waves do not drift: the dunes keep their shape. */
export const W_KX = Object.freeze(W_DIR.map((d, i) => (TAU / W_LEN[i]) * Math.sin(d * DEG)));
export const W_KZ = Object.freeze(W_DIR.map((d, i) => (TAU / W_LEN[i]) * Math.cos(d * DEG)));

/** Toward the light, normalized: ahead and to the right, fairly low, so the slopes facing the camera fall into shade (tuned). */
export const LIGHT = Object.freeze(normalize([0.55, 0.42, 0.72]));
/** The crest sheen's exponent (BP §4). */
export const SHEEN_POWER = 16;
/** Toward the viewer, for the sheen's half vector: the camera looks along +z, a little down (tuned). */
export const VIEW_DIR = Object.freeze(normalize([0, 0.35, -1]));

/** One SURF texel per CELL × CELL canvas pixels; S and OCC have one column per CELL pixels (BP §3.1, §9). */
export const CELL = 4;
/** Screen rows as 16-bit fixed point in the red and green channels: (px + ROW_OFFSET)·ROW_SCALE (BP §7). */
export const ROW_OFFSET = 1024;
export const ROW_SCALE = 8;
/** The largest row the encoding holds (65535 / 8 − 1024): "below everything". */
export const ROW_MAX = 65535 / ROW_SCALE - ROW_OFFSET;
/** Probes of the binary search in pass 3 (BP §4): 2⁹ = 512 ≥ STEPS. */
export const SEARCH_PROBES = 9;
/** A particle more than this far below the horizon at its column and depth step is hidden (BP §5.2). */
export const HIDE_TOLERANCE_PX = 1.2;

// The composite's blur (BP §6): a 3 × 3 kernel per axis, taps 2 px apart, coordinates × 1/1.01.
export const BLUR_KERNEL = Object.freeze([0.28125, 0.4375, 0.28125]);
export const BLUR_OFFSET = 2;
export const BLUR_SCALE = 1 / 1.01;

// Particles and motes (BP §5, §8).
export const GLINT_FRACTION = 0.007;
export const GLINT_NEAR = 3.3;
export const MOTE_NEAR = 3;
export const DOT_MAX_RADIUS = 1.15;
export const RESPAWN_OUT_OF_VIEW_LIFE = 0.3;
export const LIFE_MEAN = 5.5;
/** Seconds of fade-in at the start of a particle's life and fade-out at its end. */
export const FADE_S = 0.6;
/**
 * A grain's radius in world units (tuned): on screen it is DUST_SIZE·f / z px, so the look does not depend on the
 * canvas size. Never under DUST_MIN_RADIUS px (× the device-pixel ratio).
 */
export const DUST_SIZE = 0.0085;
export const DUST_MIN_RADIUS = 0.6;
/** A particle's alpha before shading (tuned). */
export const DUST_ALPHA = 0.42;
/** Dust in shadow keeps this share of its light; distant dust fades by DUST_FOG_FADE of the fog (tuned). */
export const DUST_DIFFUSE_FLOOR = 0.55;
export const DUST_FOG_FADE = 0.6;
/** The left-to-right brightness ramp starts at this share on the left edge (BP §5.2). */
export const RAMP_LEFT = 0.55;
/** Sprite shapes (BP §5.2): the glow's core share and fall-off, the bokeh's fill and where its rim starts (tuned). */
export const GLOW_CORE = 0.6;
export const GLOW_FALLOFF = 4;
export const BOKEH_FILL = 0.55;
export const BOKEH_RIM = 0.7;
/** Glints: radius in world units, and brightness over ordinary dust (tuned). */
export const GLINT_SIZE = 0.02;
export const GLINT_GAIN = 1.3;
/** A grain at rest floats REST_LIFT·(LIFT_BASE + LIFT_RANGE·r) units over the sand, for a grain of seed r. */
export const REST_LIFT = 0.05;
export const LIFT_BASE = 0.2;
export const LIFT_RANGE = 0.9;
/**
 * Which sand each range of sound moves (specs/007-kaleidoscope-random, FR-016 to FR-018). Bass: the bass grains, one
 * grain in BASS_EVERY, always placed in the closest sand in view (the best of BASS_TRIES places). Middle sounds: the
 * other grains between NEAR_END and MID_END units away. Treble: those beyond MID_END. The change from one distance to
 * the next is spread over GROUP_BLEND units.
 */
export const BASS_GRAINS = 1000; // of PARTICLES_MAX; the same share on smaller canvases
export const BASS_TRIES = 8;
export const NEAR_END = 6;
export const MID_END = 16;
export const GROUP_BLEND = 2;
/** The share of the middle and of the far grains that move. */
export const MID_SHARE = 1;
export const TREBLE_SHARE = 1;
/** Bass, middle, treble: how high a grain hops at a full level (world units), and how often (per second) (tuned). */
export const HOP_HEIGHT = Object.freeze([1.1, 0.5, 0.6]);
export const HOP_RATE = Object.freeze([1.6, 2.4, 3.5]);
/** How much brighter a group's grains are while its sound is at full level (tuned). */
export const HOP_GLOW = Object.freeze([1.5, 0.4, 2]);
/** A bass grain's size over an ordinary grain's: the bass moves the big ones. */
export const BASS_SIZE = 2.4;
/** Particles are drawn at most this far outside the view cone, in units per unit of depth (respawn margin). */
export const VIEW_MARGIN = 0.05;

// The camera (tuned) and the landscape's steady movement (specs/007-kaleidoscope-random, FR-011 and FR-012): sound
// changes neither, and the camera keeps one height, above the highest possible sand (Σ W_AMP = 2.39).
export const CAMERA_HEIGHT = 3.4;
export const FOV_Y = 50;
export const HORIZON_FRAC = 0.42;
/** How fast the landscape moves past, in units/s: always. */
export const LANDSCAPE_SPEED = 0.6;

// Shading (tuned): fog toward the haze colour by distance.
export const FOG_DISTANCE = 30;
export const FOG_MAX = 0.9;
/** Soft diffuse light: wrap, so the shadowed sides keep some light. */
export const DIFFUSE_WRAP = 0.35;
export const SHEEN_GAIN = 0.35;

// Palette positions (contracts/audio-dunes-module.md §5).
export const PAL_SKY_TOP = 0.05;
export const PAL_SKY_HORIZON = 0.55;
export const PAL_HAZE = 0.45;
export const PAL_SHADOW = 0.15;
export const PAL_LIT = 0.7;
export const PAL_DUST = 0.95;

/** The vignette that stands in for the blueprint's CSS one (tuned). */
export const VIGNETTE_STRENGTH = 0.35;
export const VIGNETTE_INNER = 0.55;

/** The band envelope pass: 32 bands, a rise of 30 ms and a fall of 300 ms. */
export const BANDS = 32;
export const SPEC_RISE_S = 0.03;
export const SPEC_FALL_S = 0.3;

/**
 * The motes (BP §5.3; tuned): height above the sand, radius in world units, alpha, the depths they live between,
 * their drift (units/s), bobbing (amplitude in units, rate in rad/s) and fade-in after a respawn.
 */
export const MOTE_HEIGHT_MIN = 0.35;
export const MOTE_HEIGHT_RANGE = 1.6;
export const MOTE_SIZE = 0.035;
export const MOTE_MIN_RADIUS = 1.5;
export const MOTE_ALPHA = 0.32;
export const MOTE_Z_MIN = 1.2;
export const MOTE_Z_MAX = 24;
export const MOTE_DRIFT = 0.25;
export const MOTE_BOB = 0.12;
export const MOTE_BOB_RATE = 0.8;
export const MOTE_FADE_S = 0.8;

/** The fixed step (studio rule): 1/60 s. */
export const DT = 1 / 60;

function normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
}

// particleCounts: linear in canvas area between a phone (390 × 844) and 1920 × 1080, clamped (BP §9).
const AREA_LOW = 390 * 844;
const AREA_HIGH = 1920 * 1080;
export const PARTICLES_MIN = 26000;
export const PARTICLES_MAX = 110000;
/** Every how many grains one is a bass grain. */
export const BASS_EVERY = Math.round(PARTICLES_MAX / BASS_GRAINS);
export const MOTES_MIN = 110;
export const MOTES_MAX = 320;

/** How many particles and motes a canvas of this size gets. */
export function particleCounts(width, height) {
  const area = Math.max(0, width) * Math.max(0, height);
  const t = Math.min(1, Math.max(0, (area - AREA_LOW) / (AREA_HIGH - AREA_LOW)));
  return {
    particles: Math.round(PARTICLES_MIN + t * (PARTICLES_MAX - PARTICLES_MIN)),
    motes: Math.round(MOTES_MIN + t * (MOTES_MAX - MOTES_MIN)),
  };
}

/**
 * Particles per CSS pixel the look is tuned for (1440 × 900 has 0.056). The count is clamped (particleCounts), so a
 * small canvas, such as the 320 × 240 catalog picture, would be six times as dense and its dust a bright fog: there
 * only a share of the particles is drawn (all of them still move), and the grains stay as sparse and as bright as on
 * a large canvas. Larger canvases are sparser, as in the blueprint.
 */
export const DUST_DENSITY_REF = 0.056;

/** The share of the particles drawn on a canvas of this size (device pixels) and device-pixel ratio, at most 1. */
export function dustShare(width, height, dpr = 1) {
  const cssArea = Math.max(1, (Math.max(0, width) * Math.max(0, height)) / (dpr * dpr));
  return Math.min(1, (DUST_DENSITY_REF * cssArea) / particleCounts(width, height).particles);
}

const INV_NEAR = 1 / Z_NEAR;
const INV_FAR = 1 / Z_FAR;

/** Depth of step k: z_k = 1 / (1/Z_NEAR + (1/Z_FAR − 1/Z_NEAR)·k/(STEPS − 1)) (BP §4). */
export function stepDepth(k) {
  return 1 / (INV_NEAR + ((INV_FAR - INV_NEAR) * k) / (STEPS - 1));
}

/** The (fractional) depth step of depth z: the inverse of stepDepth. */
export function depthStep(z) {
  return ((1 / z - INV_NEAR) / (INV_FAR - INV_NEAR)) * (STEPS - 1);
}

// ---- GLSL ----

/** A float literal that always has a decimal point (GLSL ES has no implicit int → float in constants). */
function float(x) {
  if (!Number.isFinite(x)) throw new Error(`not a finite number: ${x}`);
  const s = String(x);
  return /[.eE]/.test(s) ? (s.includes("e") && !s.includes(".") ? s.replace("e", ".0e") : s) : `${s}.0`;
}
const vec = (v) => `vec${v.length}(${v.map(float).join(", ")})`;

/** Every constant a shader uses, by GLSL type. Counts are ints; everything else is a float or a vector. */
export const GLSL_CONSTANTS = Object.freeze({
  int: { STEPS, CELL, SEARCH_PROBES, BANDS, BASS_EVERY, BASS_TRIES },
  float: {
    Z_NEAR,
    Z_FAR,
    SHEEN_POWER,
    ROW_OFFSET,
    ROW_SCALE,
    ROW_MAX,
    HIDE_TOLERANCE_PX,
    BLUR_OFFSET,
    BLUR_SCALE,
    GLINT_FRACTION,
    GLINT_NEAR,
    MOTE_NEAR,
    DOT_MAX_RADIUS,
    RESPAWN_OUT_OF_VIEW_LIFE,
    LIFE_MEAN,
    FADE_S,
    DUST_SIZE,
    DUST_MIN_RADIUS,
    DUST_ALPHA,
    DUST_DIFFUSE_FLOOR,
    DUST_FOG_FADE,
    RAMP_LEFT,
    GLOW_CORE,
    GLOW_FALLOFF,
    BOKEH_FILL,
    BOKEH_RIM,
    GLINT_SIZE,
    GLINT_GAIN,
    REST_LIFT,
    LIFT_BASE,
    LIFT_RANGE,
    NEAR_END,
    MID_END,
    GROUP_BLEND,
    MID_SHARE,
    TREBLE_SHARE,
    BASS_SIZE,
    VIEW_MARGIN,
    FOG_DISTANCE,
    FOG_MAX,
    DIFFUSE_WRAP,
    SHEEN_GAIN,
    PAL_SKY_TOP,
    PAL_SKY_HORIZON,
    PAL_HAZE,
    PAL_SHADOW,
    PAL_LIT,
    PAL_DUST,
    VIGNETTE_STRENGTH,
    VIGNETTE_INNER,
    SPEC_RISE_S,
    SPEC_FALL_S,
  },
  vec: { W_AMP, W_KX, W_KZ, LIGHT, VIEW_DIR, BLUR_KERNEL, HOP_HEIGHT, HOP_RATE, HOP_GLOW },
});

/** The `const` declarations put in front of every dunes program. */
export function glslConstants() {
  const lines = ["// generated from audioDunes/config.js, so JavaScript and GLSL can never disagree"];
  for (const [name, v] of Object.entries(GLSL_CONSTANTS.int)) lines.push(`const int ${name} = ${v};`);
  for (const [name, v] of Object.entries(GLSL_CONSTANTS.float)) lines.push(`const float ${name} = ${float(v)};`);
  for (const [name, v] of Object.entries(GLSL_CONSTANTS.vec)) lines.push(`const vec${v.length} ${name} = ${vec(v)};`);
  return lines.join("\n") + "\n";
}
