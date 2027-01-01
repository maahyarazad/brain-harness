// The catalog search (studio/core/catalogSearch.js) against the real catalog.
import { describe, expect, test } from "vitest";
import { normalize, queryWords, searchCatalog } from "../../../studio/core/catalogSearch.js";
import { CATALOG, CATEGORIES } from "../../../studio/catalog.js";

const ids = (query) => searchCatalog(CATALOG, CATEGORIES, query).map((e) => e.id);

describe("normalize", () => {
  test("drops case, accents and apostrophes, and turns dashes and other marks into spaces", () => {
    expect(normalize("Recamán's sequence")).toBe("recamans sequence");
    expect(normalize("Reaction–diffusion (Gray–Scott)")).toBe("reaction diffusion gray scott");
    expect(normalize("Sierpiński")).toBe("sierpinski");
    expect(normalize("  L-system  ")).toBe("l system");
    expect(queryWords("  Game-of  life ")).toEqual(["game", "of", "life"]);
  });
});

describe("searchCatalog", () => {
  test("an empty or blank query lists every visualization in the catalog's order", () => {
    expect(ids("")).toEqual(CATALOG.map((e) => e.id));
    expect(ids("   ")).toEqual(CATALOG.map((e) => e.id));
  });

  test("ignores accents, dashes and spaces inside names", () => {
    expect(ids("recaman")).toContain("recaman");
    expect(ids("reaction diffusion")).toContain("gray-scott");
    expect(ids("reaction-diffusion")).toContain("gray-scott");
    expect(ids("lsystem")).toContain("l-system");
    expect(ids("gameoflife").sort()).toEqual(["audio-game-of-life", "game-of-life"]);
    expect(ids("sierpinski")).toContain("pascal-mod");
  });

  test("every word must be found", () => {
    expect(ids("game life").sort()).toEqual(["audio-game-of-life", "game-of-life"]);
    expect(ids("game zebra")).toEqual([]);
  });

  test("finds a whole category by its name, and an entry by its id", () => {
    const fractals = CATALOG.filter((e) => e.category === "fractals").map((e) => e.id);
    const found = ids("fractal");
    for (const id of fractals) expect(found).toContain(id);
    expect(ids("dla")).toContain("dla");
  });

  test("names that match rank above summaries that match, and a name that starts with the query ranks first", () => {
    const fluid = ids("fluid");
    expect(fluid.slice(0, 2)).toEqual(["fluid-simulation", "audio-fluid"]); // "Fluid simulation" starts with it
    const spiral = ids("spiral");
    expect(spiral[0]).toBe("ulam-spiral");
  });

  test("a category or id only matches at the start of a word, so one letter does not match everything", () => {
    expect(ids("m").length).toBeLessThan(CATALOG.length);
    // Its category, "Simulation and emergence", has "tion" inside a word; the Game of Life's name and summary do not.
    expect(ids("tion")).not.toContain("game-of-life");
    expect(ids("simul")).toContain("game-of-life");
  });
});
