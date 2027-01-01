export default {
  idea: [
    "An L-system is a small language for growing shapes. It starts with a short text, the axiom. In every round each letter is replaced by what the rules say, all at the same time, so the text grows quickly.",
    "Then the text is read as instructions for a pen. F and G draw a line forward, f moves without drawing, + and − turn by the angle, [ remembers the place and ] returns to it. Other letters draw nothing; they only steer the replacing.",
    "The biologist Aristid Lindenmayer invented this in 1968 to describe how algae and plants grow.",
  ],
  look: "Compare a small twig with a large branch: the same rule made both. The color runs along the path of the pen from its start to its end.",
  tryThis: [
    "Choose “Fractal plant” and raise the recursion depth from 0, one step at a time.",
    "Change the angle of any preset by a few degrees. The text stays the same, but the shape is a different one.",
    "Write your own rule: start with F and the rule F=F[+F]F[-F]F.",
  ],
  settings: {
    axiom: "The text of the first round.",
    rules: "One rule in each line: a letter, an equals sign, and what replaces it. Letters without a rule stay as they are.",
    angle: "How far + and − turn the pen.",
    depth: "How many rounds of replacing there are. Each one makes the text several times longer, so very long ones stop early and a note says so.",
    palette: "The colors along the line, from its start to its end.",
  },
  presets: {
    plant: "Two rules and brackets for the branches are enough for a believable plant.",
    koch: "Every line becomes four lines of a third of the length. The curve gets longer with every round, without end.",
    snowflake: "Three Koch curves around a triangle: an endless edge around a limited area.",
    dragon: "What you get when you fold a strip of paper in half again and again, and open every fold to a right angle.",
    hilbert: "One line that visits every square of a grid without crossing itself.",
    arrowhead: "A single line that turns into the Sierpiński triangle.",
  },
};
