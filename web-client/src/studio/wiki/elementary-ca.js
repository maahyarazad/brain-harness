export default {
  idea: [
    "Here the world is a single row of cells, each on or off. The next row is worked out from this one: each cell looks at itself and its two neighbors. Those three can be on or off in eight ways, and the rule says for each of the eight whether the new cell is on.",
    "Eight answers of yes or no make 256 possible rules. Stephen Wolfram numbered them from 0 to 255 by reading the eight answers as a binary number.",
    "Some rules die at once, some repeat themselves, some look like pure chance. Rule 110 can even compute everything that a computer can.",
  ],
  look: "Time runs downward: each row is one step later than the row above it. When the picture is full, it scrolls.",
  tryThis: [
    "Start rule 30 from a single cell. The left side is regular, the middle looks random, and it stays that way.",
    "Try rule 90: one cell grows into the Sierpiński triangle.",
    "With rule 184, compare starting densities of 0.3 and 0.7. Below one half, all traffic jams dissolve.",
  ],
  settings: {
    rule: "The number of the rule, from 0 to 255.",
    width: "How many cells the row has. Its left and right ends are connected.",
    start: "Begin with one single cell that is on, or with a random row.",
    density: "Which part of a random first row is on.",
    palette: "The colors of the cells that are on, from the top of the picture to the bottom.",
  },
  presets: {
    r30: "Looks like chance, although nothing in it is random.",
    r90: "Each cell follows its two neighbors only: the Sierpiński triangle.",
    r110: "Small structures travel over a regular background and change each other when they meet.",
    r184: "A model of traffic: a car moves one place to the right when that place is free.",
  },
};
