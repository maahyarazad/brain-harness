// The Library (specs/010-studio-library-wiki, Story 1): every visualization without sound, with search and categories.
import { useCallback } from "react";
import { CATEGORIES, LIBRARY, SOUND_CATEGORY } from "../catalog.js";
import CatalogGrid from "../components/CatalogGrid.jsx";
import MyVisualizations from "../components/MyVisualizations.jsx";

const LIBRARY_CATEGORIES = CATEGORIES.filter((c) => c.id !== SOUND_CATEGORY);

/** `onFilter(query, category)` writes the search into the address; `unknown`: the address names a visualization that there is not. */
export default function LibraryPage({ query, category, unknown, onFilter, onOpen, onOpenSaved }) {
  // Handlers handed to memoized children keep their identity, so a redraw of this page does not redraw them.
  const onQuery = useCallback((q) => onFilter(q, category), [onFilter, category]);
  const onCategory = useCallback((c) => onFilter(query, c), [onFilter, query]);
  return (
    <CatalogGrid
      entries={LIBRARY}
      categories={LIBRARY_CATEGORIES}
      lede="Live visualizations of numbers, fractals, simulations and algorithms. Open one to run it and change its settings."
      query={query}
      category={category}
      onQuery={onQuery}
      onCategory={onCategory}
      onOpen={onOpen}
      notice={unknown ? "That visualization doesn't exist. Pick one from the Library." : null}
    >
      <MyVisualizations onOpen={onOpenSaved} />
    </CatalogGrid>
  );
}
