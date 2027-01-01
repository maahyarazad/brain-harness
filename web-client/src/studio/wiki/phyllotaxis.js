export default {
  idea: [
    "A sunflower makes its seeds one after the other. Each new one sits at the same angle from the last, a little farther out. Everything else follows from that one angle.",
    "At the golden angle, about 137.508°, no seed ever stands right behind an earlier one, and the head is filled without gaps. It is the circle divided by the golden section. Any fraction of a circle would put seeds in straight rows and waste the space between them.",
    "Each seed lies at a distance that grows with the square root of its number. So every seed has the same amount of room, in the middle and at the edge.",
  ],
  look: "Spirals in both directions. Count them: you will usually get neighbors from the Fibonacci numbers, such as 34 and 55, or 55 and 89.",
  tryThis: [
    "Change the angle by only 0.1°. The spirals break up into arms with gaps between them.",
    "Set 120° and 90°: three and four straight arms, because these are a third and a quarter of a circle.",
    "Turn on the animated sweep and watch the spirals form and dissolve around 137.5°.",
  ],
  settings: {
    angle: "The turn from each point to the next one. Three decimals, because such small changes matter.",
    count: "How many points there are.",
    spacing: "How far apart the points are. When they no longer fit, the whole picture shrinks.",
    dot: "How large the points are.",
    palette: "The colors, from the first point in the middle to the last at the edge.",
  },
  presets: {
    golden: "137.508°: the densest and most even head.",
    off: "A tenth of a degree more, and gaps open between the arms.",
    rational: "A quarter of a circle: every fourth point lies in the same direction.",
    mirror: "The same angle measured the other way around. The picture is its mirror image.",
  },
  sound: {
    idea: [
      "The same flower, drawn anew for every picture, always as large as the picture allows. Music changes the two things that matter most: the size of the seeds and the angle between them.",
      "The change of the angle is at most a quarter of a degree. That is enough, because it adds up from seed to seed: the thousandth seed moves by more than half a circle.",
    ],
    moves: {
      bass: "The dots swell, up to 1.6 times as large, until they almost touch.",
      mid: "The angle moves away from the golden one. The spirals wind up, break into arms, and close again when the tune stops.",
      treble: "The outer third of the seeds lights up, most of all at the very edge.",
      quiet: "The angle sways around 137.508°, by less than a twentieth of a degree, in 40 seconds.",
    },
    settings: {
      spacing: "How much room each seed has compared with its size. A larger one leaves more gaps.",
    },
    presets: {
      sunflower: "900 seeds in the colors of fire.",
      daisy: "A few large dots, which show the swelling best.",
      galaxy: "As many seeds as there can be, small and far apart.",
    },
  },
};
