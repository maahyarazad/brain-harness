export default {
  idea: [
    "Each bar is a number, and its height is the value. A sorting algorithm may only do two things: compare two numbers, and move them. The question is how few of these it needs.",
    "Bubble, insertion and selection sort are simple and go through the numbers again and again. For twice as many numbers they need about four times as many comparisons. Quick, merge and heap sort divide the work into parts, and for twice as many numbers they need only a little more than twice as many.",
    "With 1,000 random numbers that is about 500,000 comparisons for selection sort, and about 11,000 for quick sort.",
  ],
  look: "Yellow bars are being compared, red ones are being moved. Each algorithm has its own style: bubble sort carries the largest to the right, and quick sort splits the row into low and high.",
  tryThis: [
    "Give insertion sort a nearly sorted row. The simple algorithm is suddenly one of the fastest.",
    "Run the same array size with bubble sort and with merge sort, and compare the counters under the picture.",
    "Choose dots, 1,000 numbers and merge sort: short rising lines join in pairs, until one is left.",
  ],
  settings: {
    algorithm: "Which of the six sorts the row.",
    size: "How many numbers there are. Larger rows run faster, so that they also come to an end.",
    order: "How the row starts: in random order, almost sorted, the wrong way around, or with only a few different values.",
    display: "Bars that stand on the ground, or only a dot at the top of each.",
    palette: "The colors, from small values to large ones.",
  },
  presets: {
    "bubble-small": "40 bars, slow enough to follow every exchange.",
    "quick-big": "500 dots that fall into place block by block.",
    "insertion-nearly": "A nearly sorted row, the best case for insertion sort.",
    "heap-reversed": "First the row becomes a heap, then the largest value goes to the end, again and again.",
  },
};
