export default {
  idea: [
    "Pick one fixed complex number c. Then take every point z of the plane and repeat one rule: z becomes z² + c. For some points the result stays small however often you repeat it. They belong to the set and are drawn dark. All other points run away, and their color shows how quickly.",
    "Every c gives a picture of its own. The map of all of them is the Mandelbrot set: where c lies inside it, the Julia set is one connected shape, and where c lies outside, it falls apart into dust. The most interesting ones come from its edge.",
    "Gaston Julia described these sets in 1918, long before anyone could draw them.",
  ],
  look: "Turn the picture by half a circle and it looks the same: a point z and its opposite −z always share the same fate. Zoom in, and the same shapes come back smaller and smaller.",
  tryThis: [
    "Move “c, imaginary part” a hair at a time. Near some values the whole picture breaks into dust.",
    "Open the Mandelbrot set and Shift+click a point on its edge: the Julia set of that point opens here.",
    "Zoom into a spiral and raise the iteration limit until its center is sharp.",
  ],
  controls: ["Drag to move the picture.", "Scroll, pinch, double-click or press + and − to zoom. The button ⟲ shows the whole set again.", "With the picture selected, the arrow keys move it too."],
  settings: {
    cRe: "The first half of the number c, its position from left to right in the plane. Very small changes matter.",
    cIm: "The second half of c, its position up and down. At 0 the picture is the same above and below.",
    iterations: "How often the rule is repeated before a point counts as staying. Deep zooms need more, or edges look like dark blobs. More takes longer.",
    smooth: "Blends the colors into each other. Off shows one band for each number of repetitions.",
  },
  presets: {
    default: "Fine spirals of every size, wherever you look.",
    dendrite: "With c = i the set is a thin, branching line, like lightning. It has no inside at all.",
    rabbit: "Named after Adrien Douady. Wherever parts touch, three of them meet: a body and two ears.",
    sanmarco: "With c = −0.75, round shapes touch in a row, like a cathedral and its reflection in water.",
    siegel: "Inside the round regions points neither run away nor settle: they circle forever without coming back to the same place.",
  },
  sound: {
    idea: [
      "Here c travels. It goes once around the heart of the Mandelbrot set, just outside its edge, where the most detailed Julia sets are. Every place on the way has a picture of its own. Music bends the way and hurries c along.",
      "Dragging and zooming work as in the original, so you can go deep into one corner and let the music change it there.",
    ],
    moves: {
      bass: "c moves inwards over the edge. The fine arms close up into one full shape, and open again after the beat.",
      mid: "c travels up to four times as fast.",
      treble: "c trembles by a few thousandths. That is enough to shake the fine arms.",
      quiet: "Once around in two minutes.",
    },
    presets: {
      glow: "The colors of the original, blended.",
      ice: "Blue and yellow, which color-blind people can tell apart too.",
      bands: "One band for each number of repetitions, in the colors of dusk.",
    },
  },
};
