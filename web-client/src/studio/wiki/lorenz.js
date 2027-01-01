export default {
  idea: [
    "In 1963 the meteorologist Edward Lorenz reduced moving air to three numbers and three short equations. They move a point through space. It circles one side, changes to the other after a number of rounds that nobody can guess, and never takes the same path twice.",
    "Two points start here, a hundred-thousandth apart. For a while they fly together. Then the gap grows, doubles again and again, and soon they are on different sides. Lorenz asked whether the flap of a butterfly's wings could set off a tornado, and this became known as the butterfly effect.",
    "That is why weather forecasts get worse with every day, even with perfect equations: nobody knows the start exactly.",
  ],
  look: "Two lines of different colors that lie on top of each other at first. Watch the distance under the picture: it grows from almost nothing to the width of the whole shape.",
  tryThis: [
    "Press Restart and note the time at which the two lines part. Then make the offset a thousand times smaller: it only takes a little longer.",
    "Lower ρ to 14. The point comes to rest, and nothing is chaotic any more.",
    "Turn the shape until you look at it from the side. It is almost flat.",
  ],
  controls: ["Drag to turn the shape.", "With the picture selected, the arrow keys turn it too."],
  settings: {
    sigma: "How quickly x follows y. In the weather model it compares how well the air passes on motion and how well it passes on heat.",
    rho: "How strongly the air is heated from below. With the other two at their defaults, chaos begins at about 24.7.",
    beta: "The shape of the rolls of air. Lorenz used 8/3.",
    x0: "Where both points start on the x axis.",
    y0: "Where both points start on the y axis.",
    z0: "Where both points start on the z axis, which points up.",
    separation: "How far apart the two starting points are. It can be as small as a billionth.",
    trail: "How long a path stays visible. More draws more of the shape.",
    palette: "The colors of the two paths.",
  },
  presets: {
    classic: "The values that Lorenz used in 1963.",
    periodic: "Strong heating: larger, faster loops around both sides.",
    settles: "Weak heating: the point spirals into one side and stays there.",
  },
  sound: {
    idea: [
      "The two points go on circling by Lorenz's equations, and music changes these on the way: ρ stands for how strongly the air is heated from below, and the bass heats it. The picture opens with a part of the path already drawn.",
    ],
    moves: {
      bass: "ρ rises from 28 up to 45. The wings spread and move upwards, and the loops get wilder.",
      mid: "The whole shape turns up to eight times as fast.",
      treble: "Both points run up to twice as fast and draw more of the shape.",
      quiet: "The classic butterfly, turning once in 50 seconds.",
    },
    presets: {
      long: "Paths that stay for a long time, so the whole shape is always there.",
      comet: "Two short tails that chase each other.",
    },
  },
};
