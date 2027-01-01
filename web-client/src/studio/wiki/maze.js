export default {
  idea: [
    "First a maze is cut out of a grid of walls, and then a solver looks for the way from the green point to the red one.",
    "The three generators all make mazes in which exactly one way leads from any cell to any other, but in different styles. Depth-first search digs as far as it can and only then turns back, which gives long winding corridors. Prim's algorithm grows from a random cell in all directions and leaves many short dead ends. Wilson's algorithm walks at random, and every possible maze is equally likely.",
    "Breadth-first search and Dijkstra spread out evenly, like water, and find the shortest way. Here every step costs the same, so they do the same work. A* also finds it, but prefers cells that are closer to the goal and often needs to visit fewer.",
  ],
  look: "The shaded cells are the ones the solver has visited. Compare their number under the picture with the length of the way.",
  tryThis: [
    "Solve the same maze with A* and with breadth-first search, and compare how many cells were visited.",
    "Click some walls away: now there are several ways, and the solver finds the shortest.",
    "Wall in the red point and see what the solver does.",
  ],
  controls: ["Click a wall to remove it, or a gap to close it.", "Drag the green start or the red goal to another cell."],
  settings: {
    size: "How many cells the maze has from left to right.",
    generator: "Which algorithm cuts the maze.",
    solver: "Which algorithm looks for the way.",
    heuristic: "How A* guesses the distance to the goal: along the grid, or in a straight line. Along the grid is the better guess here.",
    palette: "The colors of the visited cells and of the way.",
  },
  presets: {
    "dfs-astar": "Long corridors, solved by A*.",
    "prim-bfs": "Many short dead ends, searched evenly in all directions.",
    "wilson-dijkstra": "A maze picked fairly from all possible ones, 40 cells wide.",
    big: "120 cells from left to right. Give it some time.",
  },
};
