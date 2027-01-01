export default {
  idea: [
    "This fern has no drawing behind it, only four small recipes. Each takes a point and shrinks, tilts and moves it a little. Start with any point, pick one recipe at random, apply it, draw a dot, and repeat hundreds of thousands of times.",
    "The first recipe squeezes everything into the stem. The second makes the whole leaf a little smaller and moves it up, which gives the long row of fronds. The third and fourth make the lowest left and right leaflet, which are small ferns themselves.",
    "Michael Barnsley described it in 1988 to show how little information a natural shape can need: 24 numbers and four weights.",
  ],
  look: "Each frond is a copy of the whole fern, and each leaflet of a frond is one again. Bright places got the most dots.",
  tryThis: [
    "Set the weight of the smaller copies to 0. Without the recipe that repeats the leaf, hardly anything is left.",
    "Give the right leaflet a weight of 0, and only one side grows.",
    "Lower the points to 10,000 and watch which parts fill up first.",
  ],
  settings: {
    w1: "How often the recipe for the stem is picked. Only the proportions of the four weights matter, not their sum.",
    w2: "How often the whole leaf is repeated a little smaller and higher. It needs by far the most dots.",
    w3: "How often the left leaflet is picked, compared with the other three.",
    w4: "How often the right leaflet is picked, compared with the other three.",
    points: "How many dots are drawn. More fill the finest leaflets and take longer.",
    palette: "The colors, from places with few dots to places with many.",
  },
  presets: {
    classic: "Barnsley's own weights: an even, natural fern.",
    thin: "Most dots go into the smaller copies, so the leaflets stay faint.",
    bushy: "More dots for the leaflets: a full fern with a weaker tip.",
    lopsided: "The left side gets eight times as many dots as the right.",
  },
};
