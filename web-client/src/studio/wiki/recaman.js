export default {
  idea: [
    "Start at 0 and count the steps. In step n, jump back by n if that leads to a positive number you have not been to yet. Otherwise jump forward by n. The sequence begins 0, 1, 3, 6, 2, 7, 13, 20, 12, 21, 11.",
    "Each jump is drawn as an arc between the two numbers on a line, once above it and once below it. The jumps get longer and longer, so the arcs lie inside each other like rainbows.",
    "Nobody knows whether every number appears at some point. Some small ones take an astonishingly long time.",
  ],
  look: "Groups of nested arcs: the sequence hops back and forth for a while, then leaps into a region where it has not been. The picture builds up jump by jump and shrinks to fit whenever a new record is reached.",
  tryThis: [
    "Start with 10 terms and check the first jumps with pen and paper.",
    "Compare 80 terms with 600. The groups come back at a larger size.",
    "Choose “All above” to see how the long arcs reach over whole groups of short ones.",
  ],
  settings: {
    terms: "How many numbers of the sequence are drawn.",
    arcStyle: "Arcs in turn above and below the line, all above it, or flattened so that more fit on the picture.",
    lineWidth: "How thick the arcs are. Thin lines suit many terms.",
    palette: "The colors, from the first jumps to the last.",
  },
  presets: {
    classic: "The first 80 numbers, clear enough to follow.",
    dense: "600 numbers with thin lines, where the nested groups stand out.",
  },
};
