export default {
  idea: [
    "Put N points around a circle and number them from 0. Then draw the times table of a number m: connect each point k to the point k × m. When the result is larger than N, go on counting around the circle.",
    "The lines of the 2 times table outline a heart shape, the cardioid. The 3 times table gives a nephroid, with two cusps: light that falls into a cup draws much the same curve. Each higher table adds one more cusp.",
    "The multiplier does not have to be a whole number. Between two whole numbers the curves open, swirl, and close again.",
  ],
  look: "No curve is ever drawn, only straight lines. The eye sees the curve that all of them touch. With m = 2 there is one cusp, with m = 3 two, with m = 10 nine.",
  tryThis: [
    "Turn on “Animate m” and press Pause whenever a flower closes: m is then close to a whole number.",
    "Set N to 100 and m to 51. Every second point connects to the one straight across, and all others to themselves.",
    "Lower N to 20 and follow single lines: with m = 2, point 7 leads to 14, and point 12 to 4.",
  ],
  settings: {
    m: "The number whose times table is drawn. Fractions work too.",
    N: "How many points there are on the circle, and so how many lines.",
    animate: "Lets m grow by itself. After 100 it starts again at 0.",
    rate: "How much m grows with each picture, about 60 times a second.",
    opacity: "How solid the lines are. With many points, fainter lines show more.",
    palette: "The colors around the circle, by the point where a line starts.",
  },
  presets: {
    cardioid: "The 2 times table: a heart with one cusp.",
    nephroid: "The 3 times table: a shape with two cusps, named after the kidney.",
    flower: "The 34 times table with 300 points: a rosette full of petals.",
    sweep: "Starts at m = 2 and lets m grow slowly, so the shapes turn into each other.",
  },
  sound: {
    idea: [
      "The multiplier m is never at rest. It grows all the time, and music decides how fast. The curves open, swirl and close into flowers whenever m comes past a whole number. When it has grown by N, every line is back where it began, and the way starts again.",
    ],
    moves: {
      bass: "Each beat pushes m on by up to 0.3, in a fifth of a second.",
      mid: "m grows up to twelve times as fast as in silence.",
      treble: "The lines become more solid, from faint threads to bright light.",
      quiet: "m grows by 0.1 a second, so a new flower closes every ten seconds.",
    },
    presets: {
      classic: "The usual number of points.",
      fine: "So many lines that they blend into surfaces.",
      coarse: "So few lines that you can follow each one.",
    },
  },
};
