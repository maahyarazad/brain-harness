export default {
  idea: [
    "Take any whole number. If it is even, halve it. If it is odd, triple it and add 1. Then do the same with the result. From 6 you get 3, 10, 5, 16, 8, 4, 2, 1. Every number anyone has ever tried ends at 1, but nobody has been able to prove that all of them do.",
    "Here each number's path is drawn backward, starting from 1. Every step is a short line that bends a little one way for even numbers and the other way for odd ones.",
    "Many numbers share the last part of their way, so their lines lie on top of each other and only split later. That makes the thick stems and the thin tips of the coral.",
  ],
  look: "The stems are paths that thousands of numbers use. The long lonely arms belong to numbers that take many steps. Even 27 needs 111 of them.",
  tryThis: [
    "Start with 30 numbers and raise the count slowly: you can watch the branches join.",
    "Make both angles equal but opposite, for example 10 and −10. Even steps are more common, so the coral still curls to one side.",
    "Set both angles to the same value, and every path becomes part of one circle.",
  ],
  settings: {
    count: "How many numbers are drawn, starting from 1.",
    evenAngle: "How far a line bends for an even number. Negative values bend the other way.",
    oddAngle: "How far a line bends for an odd number.",
    fit: "Makes the whole coral as large as the canvas. Off uses a fixed length for each step.",
    segment: "The length of one step, when the coral is not fitted to the canvas.",
    palette: "The colors, from short paths to long ones.",
  },
  presets: {
    coral: "The even bend is half as strong as the odd one, which gives a balanced, branching shape.",
    seaweed: "Small angles and 10,000 numbers: long, soft strands.",
    fan: "Strong bends roll the branches up into a fan.",
  },
};
