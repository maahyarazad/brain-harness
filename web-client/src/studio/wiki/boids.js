export default {
  idea: [
    "Each of these birds follows three rules, and looks only at the birds close to it. Keep away from those that are too close (separation). Fly in the same direction as the others (alignment). Stay near the middle of the group (cohesion).",
    "Nobody leads, and no bird knows the flock. It appears all the same, splits, and joins again. Craig Reynolds showed this in 1986, and films and games have used it for swarms ever since.",
  ],
  look: "Groups of one color fly the same way, because the color shows the direction. When two groups meet, watch how quickly they agree on a new one.",
  tryThis: [
    "Move the pointer slowly through a flock, then hold Shift and scare it apart.",
    "Set alignment to 0. The birds still stay together, but like mosquitoes around a lamp.",
    "Make the view radius small and then large: many small groups turn into a few big ones.",
  ],
  controls: ["Move over the picture to attract the flock.", "Hold Shift while you move to scare it away."],
  settings: {
    count: "How many birds there are.",
    separation: "How strongly birds avoid others that are closer than half the view radius.",
    alignment: "How strongly a bird turns to the direction of the birds around it.",
    cohesion: "How strongly a bird is drawn to the middle of the birds around it.",
    radius: "How far a bird can see. All three rules only count birds within it.",
    maxSpeed: "How fast they can fly. They never go slower than a third of it.",
    pointerMode: "What the pointer does: attract the birds and, with Shift, scare them; always scare them; or nothing.",
    palette: "The colors of the directions. Twilight has no seam between its two ends.",
  },
  presets: {
    flock: "All three rules in balance.",
    school: "Strong alignment and a wide view: dense groups that turn together, like fish.",
    swarm: "Much cohesion, hardly any alignment and high speed: a buzzing ball.",
    loners: "Only separation. Every bird wants to be alone.",
  },
  sound: {
    idea: [
      "The same three rules, and music changes how strongly the birds follow them. You can play along: your pointer attracts the flock and scares it with Shift, whether the microphone is on or off.",
      "The flock can only watch one point. While your pointer is over the picture, that is you, and beats make the birds faster instead of scaring them.",
    ],
    moves: {
      bass: "Each beat scares the flock from some place at the edge, for about a third of a second. With your pointer over the picture, a beat is a burst of speed.",
      mid: "Alignment and cohesion rise, so the birds fly closer together and turn as one.",
      treble: "They fly faster, up to 1.8 times.",
      quiet: "The flock as it always flies.",
    },
    presets: {
      school: "More birds that see farther and come closer: dense groups, like fish.",
      loners: "Strong separation. The birds keep their distance, until a tune brings them together.",
    },
  },
};
