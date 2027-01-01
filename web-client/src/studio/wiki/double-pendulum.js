export default {
  idea: [
    "A pendulum hangs from the end of another one. Each of them alone swings like a clock. Together they are chaotic: the lower one pulls at the upper one, the upper one throws the lower one around, and the motion never repeats.",
    "There is nothing random in it. The same start always gives the same path. But change a starting angle by a tenth of a degree, and after a few swings the path is a different one.",
    "There is no friction here, so it never comes to rest.",
  ],
  look: "The trail follows the lower weight. Wide, calm curves change into tight loops whenever the lower arm flips over.",
  tryThis: [
    "Start with “Chaotic” and watch the first ten seconds. Then change one starting angle by 0.1° and compare.",
    "Use small angles, such as 10° and 10°. Now it swings almost regularly.",
    "Make the upper weight 10 and the lower one 0.1. The upper one hardly notices the other.",
  ],
  controls: ["Drag either weight to choose where it starts."],
  settings: {
    m1: "How heavy the upper weight is.",
    m2: "How heavy the lower weight is.",
    l1: "How long the upper arm is, in meters.",
    l2: "How long the lower arm is, in meters.",
    theta1: "The angle of the upper arm at the start. 0 hangs straight down, 180 stands straight up.",
    theta2: "The angle of the lower arm at the start, also measured from straight down.",
    gravity: "How strong gravity is. 9.81 is the Earth, 1.62 the Moon.",
    trail: "How long the trail is. 0 shows only the pendulum.",
    palette: "The colors of the trail, from its old end to the new one.",
  },
  presets: {
    chaos: "A high start with enough energy for the lower arm to flip over.",
    gentle: "Small angles: a soft, almost regular swing.",
    flip: "Both arms stand almost straight up, and fall after a moment of balance.",
    heavy: "A heavy upper weight swings calmly and whips the light lower one around.",
  },
};
