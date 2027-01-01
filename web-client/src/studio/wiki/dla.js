export default {
  idea: [
    "Small particles wander at random, one at a time. When one touches the cluster it may stick, and then it is part of it. The next one sets out, thousands of times.",
    "Tips that stand out catch most of the wanderers, before these can get into the gaps between the branches. So the tips grow, get more tips, and the gaps stay empty. Frost on a window, lightning, mineral veins and some corals form in a similar way.",
    "Thomas Witten and Leonard Sander described it in 1981 as diffusion-limited aggregation.",
  ],
  look: "Branches that grow branches, with open space between them at every size. The colors show the order of arrival.",
  tryThis: [
    "Lower the stickiness to 0.05. Particles now slip deep into the gaps, and the cluster gets thick.",
    "Start from a line and a forest grows upward.",
    "Change the random seed a few times: always another cluster, always the same kind of shape.",
  ],
  settings: {
    particles: "How many particles are let loose. More give a larger cluster and take longer.",
    stickiness: "The chance that a particle sticks when it touches the cluster. At 1 it always does.",
    seedShape: "What is there at the start: one point, a line at the bottom, or a circle that grows inward.",
    quality: "Low uses only a quarter of the particles, which is much faster. Medium and High use all of them.",
    palette: "The colors, from the first particles to the last.",
  },
  presets: {
    frost: "Every touch sticks, which gives thin, feathery branches.",
    dense: "One touch in ten sticks, so the branches are thick.",
    forest: "Grows upward from a line, and the tallest trees catch most of the particles.",
    inward: "Grows from a circle toward its center.",
  },
};
