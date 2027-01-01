export default {
  idea: [
    "Pascal's triangle starts with a 1. Each number below is the sum of the two above it: 1 1, then 1 2 1, then 1 3 3 1. The numbers soon become huge, so this picture only keeps the remainder when each is divided by n, and gives every remainder a color. Remainder 0 stays dark.",
    "With n = 2 only odd and even are left, and the Sierpiński triangle appears. Every prime number n gives a triangle that repeats itself in the same way. Other numbers mix the patterns of the primes they are made of.",
  ],
  look: "Dark triangles that stand on their tips. Their size grows with the powers of n: with n = 2, a new size begins at rows 2, 4, 8, 16 and so on.",
  tryThis: [
    "Go through n = 2, 3, 5 and 7. All of them repeat the same idea with more colors.",
    "Compare 6 with 2 and 3: both patterns are in it.",
    "Set the rows to 8 and check the numbers by hand.",
  ],
  settings: {
    modulus: "The number n that everything is divided by. There are n possible remainders, and so n colors.",
    rows: "How many rows of the triangle are drawn. Powers of n, such as 256 for n = 2, end with a complete triangle.",
    palette: "The colors of the remainders from 1 upward. Remainder 0 is always dark.",
  },
  presets: {
    sierpinski: "Odd numbers are bright and even ones dark: the Sierpiński triangle.",
    mod3: "243 rows, which is 3 × 3 × 3 × 3 × 3, so the triangle ends complete.",
    mod6: "6 is 2 × 3, and the patterns of both lie over each other.",
  },
};
