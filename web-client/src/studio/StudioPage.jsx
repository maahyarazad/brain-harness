import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { useNav } from "../Root.jsx";
import { findEntry, CATEGORIES } from "./catalog.js";
import { getSaved } from "./core/storage.js";
import { SAVED_NOT_HERE } from "./core/wording.js";
import { loadPrefs, savePrefs } from "./core/prefs.js";
import CatalogGrid from "./components/CatalogGrid.jsx";
import MyVisualizations from "./components/MyVisualizations.jsx";
import Viewer from "./components/Viewer.jsx";
import Licences from "./components/Licences.jsx";
import Downloads, { DOWNLOADS_LINK, HAS_DOWNLOADS } from "./components/Downloads.jsx";
import { APP_NAME, AUTHOR, LOGO_PATH, pageTitle } from "../site.js";
import "./studio.css";

function parse(path) {
  const sub = path.replace(/^\/studio\/?/, "").replace(/\/$/, "");
  if (!sub) return { kind: "catalog" };
  if (sub.startsWith("saved/")) return { kind: "saved", id: decodeURIComponent(sub.slice(6)) };
  return { kind: "viz", id: decodeURIComponent(sub) };
}

/**
 * The title bar: the site's name, the studio's pages (the current one marked), and the motion preference. The third page,
 * with the downloads, is only on the website: its texts stay in Downloads.jsx, because this file is in the apps too.
 * Memoized: it changes only with the current page and the motion preference.
 */
const StudioHeader = memo(function StudioHeader({ current, reducedMotion, onMotionChange, navigate }) {
  // A plain click stays in the page; a click with a modifier (new tab, new window) is left to the browser.
  const go = (to) => (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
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
        <a href="/studio" aria-current={current === "catalog" ? "page" : undefined} onClick={go("/studio")}>
          Catalog
        </a>
        <a href="/studio?view=mine" aria-current={current === "mine" ? "page" : undefined} onClick={go("/studio?view=mine")}>
          My visualizations
        </a>
        {HAS_DOWNLOADS && (
          <a href="/studio?view=apps" aria-current={current === "apps" ? "page" : undefined} onClick={go("/studio?view=apps")}>
            {DOWNLOADS_LINK}
          </a>
        )}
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

export default function StudioPage({ active }) {
  const { path, search, navigate } = useNav();
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const route = useMemo(() => parse(path), [path]);
  const [prefs, setPrefs] = useState(loadPrefs);
  const [handoff, setHandoff] = useState(null); // { vizId, config, nonce } from openVisualization
  const [savedVersion, setSavedVersion] = useState(0);

  useEffect(() => savePrefs(prefs), [prefs]);

  const query = params.get("q") ?? "";
  const category = CATEGORIES.some((c) => c.id === params.get("category")) ? params.get("category") : null;
  const view = params.get("view");
  const page = view === "mine" ? "mine" : view === "apps" && HAS_DOWNLOADS ? "apps" : "catalog";

  // Tab title: the visualization (or saved version) open, else the app's name.
  const titleName =
    route.kind === "viz" ? findEntry(route.id)?.name : route.kind === "saved" ? getSaved(route.id)?.name : null;
  useEffect(() => {
    document.title = pageTitle(titleName);
  }, [titleName]);

  // Handlers handed to memoized children keep their identity, so a redraw of this page does not redraw them.
  const setFilter = useCallback(
    (q, cat) => {
      const p = new URLSearchParams();
      if (q) p.set("q", q);
      if (cat) p.set("category", cat);
      navigate(`/studio${p.toString() ? `?${p}` : ""}`, { replace: true });
    },
    [navigate]
  );
  const onQuery = useCallback((q) => setFilter(q, category), [setFilter, category]);
  const onCategory = useCallback((c) => setFilter(query, c), [setFilter, query]);

  const openViz = useCallback(
    (vizId, partial) => {
      if (partial) setHandoff({ vizId, config: partial, nonce: Date.now() });
      navigate(`/studio/${vizId}`);
    },
    [navigate]
  );
  const openSaved = useCallback((id) => navigate(`/studio/saved/${id}`), [navigate]);
  const goCatalog = useCallback(() => navigate("/studio"), [navigate]);
  const onMotionChange = useCallback((reducedMotion) => setPrefs((p) => ({ ...p, reducedMotion })), []);
  // After saving a freshly opened visualization, go to its saved copy.
  const onSavedFromViz = useCallback((r) => navigate(`/studio/saved/${r.id}`), [navigate]);
  const onSavedFromSaved = useCallback(
    (r) => {
      if (r.id !== route.id) navigate(`/studio/saved/${r.id}`);
      else setSavedVersion((v) => v + 1);
    },
    [navigate, route.id]
  );

  let body;
  if (route.kind === "saved") {
    const record = getSaved(route.id);
    const entry = record && findEntry(record.config.vizId);
    body = !entry ? (
      <div className="studio-notice-block" role="alert">
        <p>{SAVED_NOT_HERE}</p>
        <a
          href="/studio"
          onClick={(e) => {
            e.preventDefault();
            goCatalog();
          }}
        >
          Go to the catalog
        </a>
      </div>
    ) : (
      <Viewer
        key={`saved:${route.id}:${savedVersion}`}
        entry={entry}
        initialConfig={record.config}
        saved={record}
        active={active}
        motionPref={prefs.reducedMotion}
        onBack={goCatalog}
        onOpenViz={openViz}
        onSaved={onSavedFromSaved}
      />
    );
  } else if (route.kind === "viz" && findEntry(route.id)) {
    const entry = findEntry(route.id);
    const h = handoff?.vizId === route.id ? handoff : null;
    body = (
      <Viewer
        key={`viz:${route.id}:${search}:${h?.nonce ?? ""}`}
        entry={entry}
        initialConfig={h?.config ?? null}
        sharePayload={params.get("c")}
        active={active}
        motionPref={prefs.reducedMotion}
        onBack={goCatalog}
        onOpenViz={openViz}
        onSaved={onSavedFromViz}
      />
    );
  } else {
    body =
      page !== "catalog" ? (
        <>
          <div className="viewer-toolbar">
            <a
              className="btn btn-quiet back-btn"
              href="/studio"
              aria-label="Back to catalog"
              onClick={(e) => {
                if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                goCatalog();
              }}
            >
              ← Catalog
            </a>
          </div>
          {page === "apps" ? <Downloads /> : <MyVisualizations onOpen={openSaved} showEmpty />}
        </>
      ) : (
        <CatalogGrid
          query={query}
          category={category}
          onQuery={onQuery}
          onCategory={onCategory}
          onOpen={openViz}
          notice={route.kind === "viz" ? "That visualization doesn't exist. Pick one from the catalog." : null}
        >
          <MyVisualizations onOpen={openSaved} />
        </CatalogGrid>
      );
  }

  // The header marks the page it links to (a viewer is none of them).
  const current = route.kind === "saved" || (route.kind === "viz" && findEntry(route.id)) ? null : page;

  return (
    <div className="studio">
      <StudioHeader current={current} reducedMotion={prefs.reducedMotion} onMotionChange={onMotionChange} navigate={navigate} />
      <main>{body}</main>
      {current && <Licences />}
    </div>
  );
}
