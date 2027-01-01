export default {
  idea: [
    "Mark the corners of a polygon and start anywhere. Pick one corner at random, jump a fixed part of the way toward it, and draw a dot where you land. Then do the same again, hundreds of thousands of times.",
    "You would expect a cloud. Instead a sharp pattern appears that is the same every time. With three corners and jumps of one half it is the Sierpiński triangle. Chance only decides the order in which the dots arrive; where they can land at all is fixed by the corners and the jump.",
    "Rules about which corner may come next, or the center as one more target, give carpets, snowflakes and stars.",
  ],
  look: "Each part is a small copy of the whole picture: one copy for every corner. Brighter places were hit more often.",
  tryThis: [
    "Use 4 corners, any corner and a ratio of 0.5: the square just fills up. Then forbid the same corner twice, and a pattern appears.",
    "Raise the jump ratio with 3 corners. The three copies shrink and drift apart until only dust is left.",
    "Lower the number of points to 10,000 to see how the picture begins.",
  ],
  settings: {
    corners: "How many corners the polygon has.",
    ratio: "How far each jump goes toward the chosen corner. 0.5 is half the way; higher values make smaller, separate copies.",
    points: "How many dots are drawn. More show finer detail and take longer.",
    restriction: "Which corner may be picked next. Forbidding some of them cuts holes into the pattern.",
    includeCenter: "Adds the middle of the polygon as one more target.",
    palette: "The colors, from places that were hit rarely to places that were hit often.",
  },
  presets: {
    sierpinski: "Three corners and half the way: the classic triangle made of triangles.",
    vicsek: "Four corners and the center, two thirds of the way: five copies in a cross.",
    "carpet-star": "A square in which the same corner never comes twice in a row.",
    pentagon: "Five corners with a ratio close to the golden section, so the five copies just touch.",
    pentagram: "Five corners without repeats. Stars appear inside stars.",
    hexagon: "Six corners and two thirds of the way: six copies around a hole shaped like a snowflake.",
  },
};
