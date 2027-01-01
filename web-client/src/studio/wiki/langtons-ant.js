export default {
  idea: [
    "An ant stands on a grid of cells. In every step it looks at the color of its cell, turns right (R) or left (L) as the rule says for that color, changes the cell to the next color, and walks one cell forward.",
    "With the classic rule RL there are only two colors. The ant first draws small regular shapes, then makes a mess for about 10,000 steps, and then suddenly builds a straight diagonal road, 104 steps at a time. Nobody has proved that it always does so in the end, but no start without a road has ever been found.",
    "Chris Langton invented it in 1986. Longer rules have more colors and give very different results.",
  ],
  look: "The red dot is the ant. The grid is connected at its edges, so the road comes back from the other side and runs into the old pattern.",
  tryThis: [
    "Run the classic rule at high speed until the road appears, at about step 10,000.",
    "Choose RLLR: the pattern grows and stays symmetric.",
    "Make up a rule of your own, such as RLR or LLRRRLR, and see whether it ends in order or chaos.",
  ],
  settings: {
    rule: "One letter for each color, 2 to 12 of them: R turns right, L turns left.",
    ants: "How many ants walk at the same time. They change each other's tracks.",
    size: "How many cells the grid has along each side.",
    palette: "The colors of the cells. The first color of the rule is always the dark background.",
  },
  presets: {
    classic: "Two colors, long chaos, and then the road.",
    rllr: "A pattern that grows around its middle and stays symmetric.",
    llrr: "Another symmetric one, which grows without end.",
    lrrrrrllr: "Nine colors. It fills a growing square around itself.",
    crowd: "Four ants with the classic rule. Where they meet, they disturb or undo each other's work.",
  },
};
