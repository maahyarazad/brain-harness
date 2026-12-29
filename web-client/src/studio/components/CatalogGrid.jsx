import { memo, useEffect, useMemo, useRef } from "react";
import { CATALOG, CATEGORIES } from "../catalog.js";
import { searchCatalog } from "../core/catalogSearch.js";
import CatalogCard from "./CatalogCard.jsx";

const categoryName = (id) => CATEGORIES.find((c) => c.id === id)?.name ?? "";
const plural = (n) => `${n} visualization${n === 1 ? "" : "s"}`;

/**
 * What the search and the category leave. `found` is every match for the query, across all categories (the
 * category buttons count these); `matches` are the ones in the chosen category, best first; `sections` group them
 * by category, in the catalog's category order, leaving out empty ones.
 */
function filterCatalog(query, category) {
  const found = searchCatalog(CATALOG, CATEGORIES, query);
  const counts = Object.fromEntries(CATEGORIES.map((c) => [c.id, 0]));
  for (const e of found) counts[e.category] += 1;
  const matches = category ? found.filter((e) => e.category === category) : found;
  const sections = CATEGORIES.map((c) => ({ category: c, items: matches.filter((e) => e.category === c.id) })).filter((s) => s.items.length);
  return { found, counts, matches, sections };
}

/** The line under the search: how many visualizations are shown, and for what. */
function resultText(query, category, shown) {
  const q = query.trim();
  const where = category ? ` in ${categoryName(category)}` : "";
  if (!q) return `${plural(shown)}${where}`;
  if (!shown) return `No visualizations${where} match “${q}”.`;
  return `${plural(shown)}${where} ${shown === 1 ? "matches" : "match"} “${q}”`;
}

/** Typing in a field: the "/" shortcut leaves it alone. */
const isTyping = (el) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

function SearchIcon() {
  return (
    <svg className="search-icon" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
      <circle cx="8.5" cy="8.5" r="5.75" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12.8 12.8 17 17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function CatalogGrid({ query, category, onQuery, onCategory, onOpen, notice, children }) {
  // Only recomputed when the search or the category changes, not on every redraw of the page.
  const { found, counts, matches, sections } = useMemo(() => filterCatalog(query, category), [query, category]);
  const inputRef = useRef(null);

  // "/" anywhere on the catalog (outside a text field) jumps to the search box.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      e.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const clearSearch = () => {
    onQuery("");
    inputRef.current?.focus();
  };

  return (
    <div className="catalog">
      {notice && (
        <p className="studio-notice" role="status">
          {notice}
        </p>
      )}
      {children}
      <div className="catalog-filters">
        <p className="catalog-lede">Live visualizations of numbers, fractals, simulations and sound. Open one to run it and change its settings.</p>
        <div className="search-field">
          <SearchIcon />
          <label htmlFor="catalog-search" className="sr-only">
            Search visualizations
          </label>
          <input
            ref={inputRef}
            id="catalog-search"
            type="search"
            placeholder="Search visualizations"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Escape") return;
              e.preventDefault();
              if (query) onQuery("");
              else e.currentTarget.blur();
            }}
          />
          {query ? (
            <button type="button" className="search-clear" aria-label="Clear search" title="Clear search (Esc)" onClick={clearSearch}>
              <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false">
                <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          ) : (
            <kbd className="search-key" title="Press / to search" aria-hidden="true">
              /
            </kbd>
          )}
        </div>
        <div className="chips" role="group" aria-label="Category">
          <button type="button" className={`chip${!category ? " active" : ""}`} aria-pressed={!category} onClick={() => onCategory(null)}>
            <span className="chip-label">All</span>
            <span className="chip-count" aria-hidden="true">
              {found.length}
            </span>
          </button>
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`chip${category === c.id ? " active" : ""}${counts[c.id] ? "" : " chip-empty"}`}
              aria-pressed={category === c.id}
              onClick={() => onCategory(c.id)}
            >
              <span className="chip-label">{c.name}</span>
              <span className="chip-count" aria-hidden="true">
                {counts[c.id]}
              </span>
            </button>
          ))}
        </div>
        <p className="catalog-count" role="status">
          {resultText(query, category, matches.length)}
        </p>
        {!matches.length && (
          <div className="catalog-empty">
            {category && found.length > 0 && (
              <button type="button" className="btn" onClick={() => onCategory(null)}>
                Search all categories
              </button>
            )}
            {query.trim() && (
              <button type="button" className="btn" onClick={clearSearch}>
                Clear search
              </button>
            )}
          </div>
        )}
      </div>
      {sections.map(({ category: c, items }) => (
        <section key={c.id} aria-labelledby={`cat-${c.id}`} className="catalog-section">
          <div className="catalog-section-head">
            <h2 id={`cat-${c.id}`}>{c.name}</h2>
            <span className="catalog-section-count" aria-hidden="true">
              {items.length}
            </span>
          </div>
          <ul className="cards">
            {items.map((e) => (
              <li key={e.id}>
                <CatalogCard entry={e} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export default memo(CatalogGrid);
