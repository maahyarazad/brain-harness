// specs/010-studio-library-wiki/contracts/addresses.md: which address shows what, and where the older ones lead.
import { describe, expect, test } from "vitest";
import { CATALOG, LIBRARY, STUDIO, findEntry } from "../../../studio/catalog.js";
import { addressOf, leadOn, parseRoute, savedAddress, sectionOf, wikiAddressOf } from "../../../studio/core/addresses.js";
import { LINKS_101, PAGES_101 } from "../../helpers/version101.js";

const led = (address) => {
  const url = new URL(address, "https://x.test");
  const to = leadOn(url.pathname, url.search, url.hash);
  return to.path + to.search + to.hash;
};
const route = (address) => {
  const url = new URL(address, "https://x.test");
  return parseRoute(url.pathname, url.search);
};

describe("the two sections", () => {
  test("together they are the catalog, and only the category decides", () => {
    expect([...STUDIO, ...LIBRARY].map((e) => e.id).sort()).toEqual(CATALOG.map((e) => e.id).sort());
    expect(STUDIO.every((e) => e.category === "sync-audio-visual" && sectionOf(e) === "studio")).toBe(true);
    expect(LIBRARY.every((e) => sectionOf(e) === "library")).toBe(true);
    expect(LIBRARY).toHaveLength(24);
  });

  test("each visualization has one address, with or without a link's settings", () => {
    expect(addressOf(findEntry("julia"))).toBe("/library/julia");
    expect(addressOf(findEntry("julia"), { payload: "1.abc" })).toBe("/library/julia?c=1.abc");
    expect(addressOf(findEntry("audio-dunes"))).toBe("/studio/audio-dunes");
    expect(new Set(CATALOG.map((e) => addressOf(e))).size).toBe(CATALOG.length);
  });

  test("a sound version is explained with its original", () => {
    expect(wikiAddressOf({ id: "julia" })).toBe("/wiki/julia");
    expect(wikiAddressOf({ id: "audio-julia", original: "julia" })).toBe("/wiki/julia#sound");
  });
});

describe("what an address shows", () => {
  test.each([
    ["/studio", { page: "studio", id: null }],
    ["/studio/", { page: "studio", id: null }],
    ["/studio/audio-dunes?c=1.x", { page: "studio", id: "audio-dunes", payload: "1.x" }],
    ["/studio/saved/a-b", { page: "saved", id: "a-b" }],
    ["/studio/saved/a%20b", { page: "saved", id: "a b" }],
    ["/studio?view=mine", { page: "mine", id: null }],
    ["/studio?view=apps", { page: "apps", id: null }],
    ["/studio?view=other", { page: "studio", id: null }],
    ["/library", { page: "library", id: null, query: "", category: null }],
    ["/library?q=spiral&category=fractals", { page: "library", query: "spiral", category: "fractals" }],
    ["/library?category=sync-audio-visual", { page: "library", category: null }],
    ["/library?category=nonsense", { page: "library", category: null }],
    ["/library/julia/", { page: "library", id: "julia" }],
    ["/wiki", { page: "wiki", id: null }],
    ["/wiki/boids", { page: "wiki", id: "boids" }],
    ["/studio/%E0%A4%A", { page: "studio", id: "%E0%A4%A" }],
    ["/elsewhere", { page: "studio", id: null }],
  ])("%s", (address, wanted) => expect(route(address)).toMatchObject(wanted));

  test("a saved record's id survives the way into an address and back", () => {
    for (const id of ["3f2a", "a b/c?d#e", "100%"]) expect(route(savedAddress(id))).toMatchObject({ page: "saved", id });
  });
});

describe("where older addresses lead", () => {
  test.each([
    ["/studio/julia", "/library/julia"],
    ["/studio/julia/", "/library/julia"],
    ["/studio/julia?c=1.abc", "/library/julia?c=1.abc"],
    ["/library/audio-dunes?c=1.abc", "/studio/audio-dunes?c=1.abc"],
    ["/studio/kaleidoscope?c=1.abc", "/studio/kaleidoscope-custom?c=1.abc"],
    ["/library/kaleidoscope", "/studio/kaleidoscope-custom"],
    ["/wiki/kaleidoscope", "/wiki/kaleidoscope-custom"],
    ["/studio?q=spiral", "/library?q=spiral"],
    ["/studio?category=fractals", "/library?category=fractals"],
    ["/studio?q=a&category=simulation", "/library?q=a&category=simulation"],
    ["/studio?category=sync-audio-visual", "/studio"],
  ])("%s → %s", (from, to) => expect(led(from)).toBe(to));

  test.each([
    "/studio", "/library", "/wiki", "/playground", "/studio?view=mine", "/studio?view=apps", "/studio?view=mine&q=a", "/studio?category=nonsense",
    "/studio/saved/julia", "/studio/audio-dunes?c=1.abc", "/library/julia?c=1.abc", "/wiki/julia#sound",
    "/studio/nobody", "/library/nobody?c=1.a", "/wiki/nobody", "/studio/%E0%A4%A", "/studio/constructor",
  ])("%s stays", (address) => expect(led(address)).toBe(address));

  test.each(LINKS_101)("/studio/$id of version 1.0.1", ({ id, opens, payload }) => {
    const entry = findEntry(opens);
    expect(led(`/studio/${id}`)).toBe(addressOf(entry));
    expect(led(`/studio/${id}?c=${payload}`)).toBe(addressOf(entry, { payload }));
  });

  test("nothing is led on twice", () => {
    for (const address of [...PAGES_101, ...LINKS_101.map((l) => `/studio/${l.id}`), ...CATALOG.flatMap((e) => [`/library/${e.id}`, `/wiki/${e.id}`, `/studio/${e.id}?c=1.a`])]) {
      expect(led(led(address))).toBe(led(address));
    }
  });
});
