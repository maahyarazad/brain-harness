// The Wiki's pages (specs/010-studio-library-wiki/contracts/wiki-page.md): one file for each visualization, with the
// name of its id, loaded when its page opens. A sound version is explained on the page of its original.
import { CATALOG } from "../catalog.js";

const FILES = import.meta.glob(["./*.js", "!./index.js", "!./shared.js"], { import: "default" });

/** [{ id, entry, load }] in the order of the catalog. `load()` gives the page's texts. */
export const WIKI = CATALOG.filter((entry) => !entry.original).map((entry) => ({ id: entry.id, entry, load: FILES[`./${entry.id}.js`] }));
