export default {
  idea: [
    "Any closed outline can be drawn by a chain of circles. Each circle turns at a steady speed, and each one rides on the edge of the one before. The pen is at the end of the chain.",
    "The speeds are whole numbers: one turn for each drawing, two, three, and so on, in both directions. How large each circle is and where it starts is worked out from the outline. This is the Fourier transform, which also splits sound into its frequencies. A close relative of it makes JPEG pictures small.",
    "The circles are sorted by size. The first few give the rough shape, and the small ones add corners and detail.",
  ],
  look: "With few circles corners are round. With many, tiny circles whirl at the end of the chain just to make one corner sharp.",
  tryThis: [
    "Start the star with 2 circles and add them one by one.",
    "Choose “Your drawing” and write your first name in one closed line.",
    "Hide the circles and watch only the pen.",
  ],
  controls: ["Choose “Your drawing” under Outline. Then hold the button and draw a closed line on the picture."],
  settings: {
    circles: "How many circles are in the chain, the largest first.",
    shape: "What is drawn. “Your drawing” waits for a line of your own.",
    showCircles: "Shows the circles and the arms between them. Off leaves only the drawing.",
    palette: "The colors of the drawing and of the circles.",
  },
  presets: {
    rough: "Five circles already make a heart that you can recognize.",
    sharp: "150 circles give the star sharp points.",
    square: "20 circles for a square. Its corners are still a little round.",
  },
};
