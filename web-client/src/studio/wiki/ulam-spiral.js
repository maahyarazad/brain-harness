export default {
  idea: [
    "Write 1 in the middle and the following numbers around it in a spiral. Then mark only the primes, the numbers that nothing divides except 1 and themselves.",
    "Stanislaw Ulam did this in 1963 during a boring talk, and saw that the primes line up along diagonals. Each diagonal follows a formula such as 4n² + 2n + 1, and some formulas give far more primes than others. Nobody has fully explained why.",
    "The Sacks spiral puts each number n at the distance √n from the middle and makes one turn from one square number to the next. So 1, 4, 9 and 16 lie on a straight line, and the primes lie on curves.",
  ],
  look: "Broken diagonal lines, some much denser than others, and some diagonals with almost no dots at all.",
  tryThis: [
    "Choose “Start at 41”. The long line through the middle follows Euler's formula n² + n + 41, which gives 40 primes in a row.",
    "Switch between the three shapes with the same numbers. The lines change their direction, but they stay.",
    "Move over the dots and read under the picture which number you are on.",
  ],
  controls: ["Move over the picture to see which number is there and whether it is a prime."],
  settings: {
    start: "The number in the middle. Other starts bring other diagonals to the middle.",
    shape: "Square goes around in a square grid, Hexagonal in a honeycomb, and Sacks in a smooth spiral.",
    size: "How many numbers the spiral has. Many show the lines, few show the single numbers.",
    dot: "How large the dots are. They never grow larger than their place in the spiral.",
    showComposite: "Also shows all other numbers as faint dots.",
    palette: "The colors, from the middle to the outside.",
  },
  presets: {
    classic: "40,000 numbers in a square, where the diagonals are easy to see.",
    sacks: "60,000 numbers in a smooth spiral, where the primes lie on curves.",
    start41: "Starts with 41, so Euler's formula for primes lies on the diagonal through the middle.",
  },
};
