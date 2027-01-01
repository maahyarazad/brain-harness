export default {
  idea: [
    "Two chemicals, U and V, spread over a surface. Where they meet, V turns U into more V. U is filled up all the time, at the feed rate, and V is taken away, at the kill rate. That is the whole recipe, the Gray–Scott model.",
    "U spreads faster than V. So a spot of V uses up the U around it and keeps other spots away, and the spots arrange themselves into patterns. Alan Turing suggested in 1952 that stripes and spots on animals begin in a similar way.",
    "Tiny changes of the two rates decide between spots that divide like cells, mazes, holes, coral and waves.",
  ],
  look: "Edges that grow until they come close to another edge, and then stop. Bright places have much V.",
  tryThis: [
    "Choose “Mitosis” and watch single spots stretch and split in two.",
    "Draw a line across a finished pattern and see how it heals.",
    "Move the kill rate up by 0.001 at a time until everything disappears.",
  ],
  controls: ["Drag over the picture to add more V."],
  settings: {
    feed: "How fast new U is filled up. It also thins out V.",
    kill: "How fast V is taken away. A little too much, and the pattern dies.",
    du: "How fast U spreads. Together with the next one it sets the size of the pattern.",
    dv: "How fast V spreads. Patterns need it to be clearly slower than U.",
    size: "How fine the surface is. A larger one has room for more of the pattern and takes longer to fill.",
    palette: "The colors, from no V to much V.",
  },
  presets: {
    coral: "Branches that grow from every spot and fill the surface.",
    mitosis: "Spots that grow, divide and push each other apart.",
    maze: "Long stripes that meander and never cross.",
    holes: "A bright surface with dark holes that keep their distance.",
    waves: "Restless waves that run through each other and never settle.",
  },
};
