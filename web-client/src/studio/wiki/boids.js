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
};
