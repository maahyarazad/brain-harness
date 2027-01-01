import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNav } from "../Root.jsx";
import { findEntry, STUDIO } from "./catalog.js";
import { addressOf, leadOn, parseRoute, savedAddress, sectionOf } from "./core/addresses.js";
import { getSaved } from "./core/storage.js";
import { SAVED_NOT_HERE } from "./core/wording.js";
import { loadPrefs, savePrefs } from "./core/prefs.js";
import CatalogCard from "./components/CatalogCard.jsx";
import Viewer from "./components/Viewer.jsx";
import Licences from "./components/Licences.jsx";
import Downloads, { DOWNLOADS_LINK, HAS_DOWNLOADS } from "./components/Downloads.jsx";
import { APP_NAME, AUTHOR, LOGO_PATH, pageTitle } from "../site.js";
import "./studio.css";

// Only what the first page needs is in this file's chunk (build/bootAssets.js lists it for the start screen).
const LibraryPage = lazy(() => import("./pages/LibraryPage.jsx"));
const MyVisualizations = lazy(() => import("./components/MyVisualizations.jsx"));

/** A plain click stays in the page; a click with a modifier (new tab, new window) is left to the browser. */
const isPlainClick = (e) => !(e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);

/** What the header links to. The page with the downloads is only on the website: its texts stay in Downloads.jsx, because this file is in the apps too. */
const PAGES = [
  { page: "studio", name: "Studio", href: "/studio" },
  { page: "library", name: "Library", href: "/library" },
  { page: "mine", name: "My visualizations", href: "/studio?view=mine" },
  ...(HAS_DOWNLOADS ? [{ page: "apps", name: DOWNLOADS_LINK, href: "/studio?view=apps" }] : []),
];

/**
 * The title bar: the site's name, its pages (the present one marked), and the motion preference.
 * Memoized: it changes only with the present page and the motion preference.
 */
const StudioHeader = memo(function StudioHeader({ current, reducedMotion, onMotionChange, navigate }) {
  const go = (to) => (e) => {
    if (!isPlainClick(e)) return;
    e.preventDefault();
    navigate(to);
  };
  return (
    <header className="studio-header">
      <div className="brand">
        <h1>
          <a href="/studio" onClick={go("/studio")}>
            <img className="app-logo" src={LOGO_PATH} alt="" width={32} height={32} />
            {APP_NAME}
          </a>
        </h1>
        <span className="app-byline">by {AUTHOR}</span>
      </div>
      <nav className="studio-nav" aria-label="Studio">
        {PAGES.map(({ page, name, href }) => (
          <a key={page} href={href} aria-current={current === page ? "page" : undefined} onClick={go(href)}>
            {name}
          </a>
        ))}
      </nav>
      <label className="motion">
        <span>Motion</span>
        <select value={reducedMotion} onChange={(e) => onMotionChange(e.target.value)}>
          <option value="system">System</option>
          <option value="on">Reduce (start paused)</option>
          <option value="off">Full</option>
        </select>
      </label>
    </header>
  );
});

/** What an address shows: its page, and for a viewer the visualization (`entry`) and the saved record. */
function resolveRoute(path, search) {
  const route = parseRoute(path, search);
  if (route.page === "saved") {
    const record = getSaved(route.id);
    return { ...route, record, entry: record && findEntry(record.config.vizId) };
  }
  if (route.page === "apps" && !HAS_DOWNLOADS) return { ...route, page: "studio" };
  if ((route.page === "studio" || route.page === "library") && route.id) return { ...route, entry: findEntry(route.id) };
  return route;
}

export default function StudioPage({ active }) {
  const { path, search, hash, navigate } = useNav();
  // An older address shows what it leads to at once, and then gives way to the new one.
  const at = useMemo(() => leadOn(path, search, hash), [path, search, hash]);
  const moved = at.path !== path || at.search !== search || at.hash !== hash;
  useEffect(() => {
    if (moved) navigate(at.path + at.search + at.hash, { replace: true });
  }, [moved, at, navigate]);

  const [prefs, setPrefs] = useState(loadPrefs);
  const [handoff, setHandoff] = useState(null); // { vizId, config, nonce } from openVisualization
  const [savedVersion, setSavedVersion] = useState(0);
  // savedVersion: a record that was saved again is read again.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const route = useMemo(() => resolveRoute(at.path, at.search), [at, savedVersion]);
  const { page, entry, record } = route;

  useEffect(() => savePrefs(prefs), [prefs]);

  // Tab title: the visualization (or saved version) open, the Library, else the app's name.
  const titleName = record?.name ?? entry?.name ?? (page === "library" ? "Library" : null);
  useEffect(() => {
    document.title = pageTitle(titleName);
  }, [titleName]);

  // The way back from a visualization leads to the Library as it was left, with its search.
  const librarySearch = useRef("");
  if (page === "library" && !route.id) librarySearch.current = at.search;

  // Handlers handed to memoized children keep their identity, so a redraw of this page does not redraw them.
  const onFilter = useCallback(
    (q, cat) => {
      const p = new URLSearchParams();
      if (q) p.set("q", q);
      if (cat) p.set("category", cat);
      navigate(`/library${p.toString() ? `?${p}` : ""}`, { replace: true });
    },
    [navigate]
  );
  const openViz = useCallback(
    (vizId, partial) => {
      if (partial) setHandoff({ vizId, config: partial, nonce: Date.now() });
      navigate(addressOf(findEntry(vizId)));
    },
    [navigate]
  );
  const openSaved = useCallback((id) => navigate(savedAddress(id)), [navigate]);
  const goLibrary = useCallback(() => navigate(`/library${librarySearch.current}`), [navigate]);
  const goStudio = useCallback(() => navigate("/studio"), [navigate]);
  const onMotionChange = useCallback((reducedMotion) => setPrefs((p) => ({ ...p, reducedMotion })), []);
  // After saving, go to the saved copy; a record that was saved again is opened again.
  const onSaved = useCallback(
    (r) => {
      if (page === "saved" && r.id === route.id) setSavedVersion((v) => v + 1);
      else navigate(savedAddress(r.id));
    },
    [navigate, page, route.id]
  );

  const section = entry ? sectionOf(entry) : page;

  let body;
  if (entry) {
    const h = handoff?.vizId === entry.id && page !== "saved" ? handoff : null;
    const inLibrary = section === "library";
    body = (
      <Viewer
        key={record ? `saved:${route.id}:${savedVersion}` : `viz:${entry.id}:${at.search}:${h?.nonce ?? ""}`}
        entry={entry}
        initialConfig={record?.config ?? h?.config ?? null}
        sharePayload={record ? null : route.payload}
        saved={record ?? undefined}
        active={active}
        motionPref={prefs.reducedMotion}
        backTo={inLibrary ? "Library" : "Studio"}
        onBack={inLibrary ? goLibrary : goStudio}
        onOpenViz={openViz}
        onSaved={onSaved}
      />
    );
  } else if (page === "saved") {
    body = (
      <div className="studio-notice-block" role="alert">
        <p>{SAVED_NOT_HERE}</p>
        <a
          href="/library"
          onClick={(e) => {
            if (!isPlainClick(e)) return;
            e.preventDefault();
            goLibrary();
          }}
        >
          Go to the Library
        </a>
      </div>
    );
  } else if (page === "mine" || page === "apps") {
    body = (
      <>
        <div className="viewer-toolbar">
          <a
            className="btn btn-quiet back-btn"
            href="/studio"
            aria-label="Back to the Studio"
            onClick={(e) => {
              if (!isPlainClick(e)) return;
              e.preventDefault();
              goStudio();
            }}
          >
            ← Studio
          </a>
        </div>
        {page === "apps" ? <Downloads /> : <MyVisualizations onOpen={openSaved} showEmpty />}
      </>
    );
  } else if (page === "studio") {
    body = (
      <section className="catalog-section" aria-labelledby="with-sound">
        {route.id && (
          <p className="studio-notice" role="status">
            That visualization doesn't exist. Pick one from the Studio.
          </p>
        )}
        <div className="catalog-section-head">
          <h2 id="with-sound">Move with sound</h2>
        </div>
        <ul className="cards">
          {STUDIO.map((e) => (
            <li key={e.id}>
              <CatalogCard entry={e} onOpen={openViz} />
            </li>
          ))}
        </ul>
      </section>
    );
  } else {
    body = <LibraryPage query={route.query} category={route.category} unknown={Boolean(route.id)} onFilter={onFilter} onOpen={openViz} onOpenSaved={openSaved} />;
  }

  return (
    <div className="studio">
      <StudioHeader current={section} reducedMotion={prefs.reducedMotion} onMotionChange={onMotionChange} navigate={navigate} />
      <main>
        {entry ? (
          body
        ) : (
          // Not around a viewer: React would keep it running, hidden, while the next page's file loads.
          <Suspense fallback={<p className="studio-loading">Loading…</p>}>{body}</Suspense>
        )}
      </main>
      {!entry && page !== "saved" && <Licences />}
    </div>
  );
}
