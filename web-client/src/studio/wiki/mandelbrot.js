export default {
  idea: [
    "Each point of the plane stands for one complex number c. Start with z = 0 and repeat one rule: z becomes z² + c. For some c the result stays small forever. These numbers are the Mandelbrot set, drawn dark. For all others z runs away, and the color shows how quickly.",
    "The rule fits in one line, and yet the edge never gets simple. However far you zoom in, there are new spirals, threads and small copies of the whole set.",
    "It is also a map of all Julia sets: each point here tells what the Julia set for that c looks like.",
  ],
  look: "The large heart shape (a cardioid) with a circle to its left, and ever smaller buds around them. Thin threads connect everything: the set is in one piece, even where it looks like scattered islands.",
  tryThis: [
    "Zoom into the valley between the heart and the circle. It is full of spirals that look like seahorses.",
    "Look for a small copy of the whole set on the thread that leads to the left.",
    "Shift+click points inside, outside and on the edge, and compare the Julia sets that open.",
  ],
  controls: ["Drag to move the picture.", "Scroll, pinch, double-click or press + and − to zoom. The button ⟲ shows the whole set again.", "Shift+click a point to open the Julia set for that c.", "With the picture selected, the arrow keys move it too."],
  settings: {
    iterations: "How often the rule is repeated before a point counts as staying. Deep zooms need more, or details fill up with dark. More takes longer.",
    smooth: "Blends the colors into each other. Off shows one band for each number of repetitions.",
  },
  presets: { sweep: "Zooms slowly into a place in the valley of the seahorses, and out again." },
};
