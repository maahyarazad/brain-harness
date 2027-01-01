export default {
  idea: [
    "Scatter some points. Then give every place on the plane to the point that is closest to it. Each point gets an area of its own, its Voronoi cell, and the plane looks like stained glass.",
    "Cells like these answer simple questions: which hospital is the nearest, which tower does a phone talk to? They also resemble a giraffe's coat, dried mud and soap foam.",
    "Connect all points whose cells touch, and you get the Delaunay triangulation: a net of triangles that avoids long thin ones. Maps and computer games use it to draw landscapes.",
  ],
  look: "Every wall lies exactly halfway between two points, and where three walls meet, three points are equally far away.",
  tryThis: [
    "Raise the relaxation steps one at a time. The cells become even, like a honeycomb.",
    "Choose “Both” and check that each line of the net joins two cells that touch.",
    "Drag one point through the others and watch which cells it changes: only its neighbors.",
  ],
  controls: ["Click to add a point.", "Drag a point to move it.", "Right-click a point to remove it. At least three stay."],
  settings: {
    count: "How many points are scattered at random.",
    metric: "How distance is measured: in a straight line, or along streets that only run across and down. Streets give cells with straight and diagonal walls, and use at most 500 points.",
    relax: "How many times each point moves to the middle of its cell. This makes the cells more even.",
    show: "The cells, the net of triangles, or both.",
    palette: "The colors of the cells. They are picked at random and have no meaning.",
  },
  presets: {
    glass: "120 random points, as they fell.",
    honeycomb: "200 points after 30 steps of relaxation: almost a honeycomb.",
    mesh: "Only the net of triangles, with 300 points.",
    city: "60 points and distance along streets.",
  },
};
