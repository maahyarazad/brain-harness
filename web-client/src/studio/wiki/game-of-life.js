export default {
  idea: [
    "Each cell of a grid is alive or dead. At every step all cells look at their eight neighbors at once. In John Conway's rule from 1970, a dead cell with exactly three living neighbors comes alive, and a living one stays alive with two or three. All others die or stay dead.",
    "Nobody steers what happens next. From a random start, still blocks, blinking bars and gliders that crawl over the grid appear by themselves. People have even built computers out of these cells.",
    "The rule is written as B3/S23: born with 3, survives with 2 or 3. Other numbers give other worlds.",
  ],
  look: "After the first wild steps, most of the grid calms down to small shapes that stand still or blink. Gliders, five cells each, move diagonally until they hit something.",
  tryThis: [
    "Pause, clear the grid with C, and draw three cells in a row. Play: they blink.",
    "Draw a glider: one cell, one to its lower right, and three in a row below them.",
    "Set the starting density to 0.05 and then to 0.9. Both calm down quickly; life needs something in between.",
  ],
  controls: ["Click or drag to bring cells to life. Start on a living cell to erase instead.", "Press C with the picture selected to clear the grid."],
  settings: {
    rule: "B and the numbers of neighbors that bring a dead cell to life, then S and the numbers that keep a living one alive.",
    size: "How many cells there are from left to right.",
    density: "Which part of the cells is alive at the start: 0 none, 1 all.",
    wrap: "Connects the left edge with the right and the top with the bottom. Off means that nothing lives beyond the edge.",
    palette: "Decides the color of the living cells.",
  },
  presets: {
    conway: "The classic rule, started from a random grid.",
    highlife: "Cells are also born with six neighbors. This world has a small shape that copies itself.",
    seeds: "No cell survives a step, and yet two neighbors are enough for a new one: everything explodes.",
    daynight: "Living and dead cells follow the same rule, so islands in either of them behave alike.",
    gun: "Bill Gosper's glider gun from 1970. It sends out a new glider every 30 steps, forever.",
  },
  sound: {
    idea: [
      "The rule stays what it is; music decides when something new happens and how fast time passes. Without new cells, any grid calms down sooner or later. With music it never does.",
    ],
    moves: {
      bass: "Each beat puts three to six groups of five cells on the grid. They are R-pentominoes: left alone, such a tiny shape needs more than a thousand generations to calm down.",
      mid: "Time runs faster, up to 30 generations a second.",
      treble: "A bright sound that starts sends out a glider, a louder one two of them.",
      quiet: "Six generations a second, and a new group every ten seconds.",
    },
    presets: {
      large: "Fewer, larger cells, so that each one can be seen.",
    },
  },
};
