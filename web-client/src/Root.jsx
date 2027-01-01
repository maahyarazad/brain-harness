import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useState } from "react";

// Both are loaded on demand: studio pages never load the Playground
// (and so never contact the MCP server), and /playground never loads the studio.
const App = lazy(() => import("./App.jsx"));
const StudioPage = lazy(() => import("./studio/StudioPage.jsx"));
// Development only: the page that generates the catalog pictures. The condition
// is a build-time constant, so production builds drop it entirely.
const ThumbnailStudio = import.meta.env.DEV ? lazy(() => import("./studio/dev/ThumbnailStudio.jsx")) : null;
export const THUMBNAILS_PATH = "/studio/__thumbnails";
// Development only, same rule: the page that measures frame times (specs/005-.../research.md R10).
const BenchPage = import.meta.env.DEV ? lazy(() => import("./studio/dev/BenchPage.jsx")) : null;
export const BENCH_PATH = "/studio/__bench";

export const NavContext = createContext({ path: "/", search: "", hash: "", state: null, navigate: () => {} });
export const useNav = () => useContext(NavContext);

export const PLAYGROUND_PATH = "/playground";
/** The site's three sections. StudioPage shows all of them, and leads older addresses on (studio/core/addresses.js). */
const isSectionPath = (p) => /^\/(studio|library|wiki)(\/|$)/.test(p);

/**
 * Where a location really goes. The studio is the home page: "/" and any
 * unknown path become /studio (keeping the query). The Playground is kept but
 * unlinked; it only opens at /playground.
 */
function resolve(path, search, hash) {
  if (path === PLAYGROUND_PATH || isSectionPath(path)) return { path, search, hash };
  return { path: "/studio", search, hash: "" };
}

function readLocation() {
  const { pathname, search, hash } = window.location;
  const loc = resolve(pathname, search, hash);
  if (loc.path !== pathname) window.history.replaceState(window.history.state, "", loc.path + loc.search);
  // What a page left here for the way back (Viewer.jsx: its settings).
  return { ...loc, state: window.history.state };
}

/** Top-level shell: the Visualization Playground (the studio), or the MCP playground at /playground. */
export default function Root() {
  const [loc, setLoc] = useState(readLocation);

  useEffect(() => {
    const onPop = () => setLoc(readLocation());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate = useCallback((to, { replace = false } = {}) => {
    const url = new URL(to, window.location.origin);
    const next = resolve(url.pathname, url.search, url.hash);
    const address = next.path + next.search + next.hash;
    if (address !== window.location.pathname + window.location.search + window.location.hash) {
      window.history[replace ? "replaceState" : "pushState"](null, "", address);
    }
    setLoc({ ...next, state: null });
  }, []);

  const isPlayground = loc.path === PLAYGROUND_PATH;

  // Studio pages set their own titles (StudioPage); the MCP playground keeps its name.
  useEffect(() => {
    if (isPlayground) document.title = "Brain Harness";
  }, [isPlayground]);

  const nav = useMemo(() => ({ ...loc, navigate }), [loc, navigate]);

  return (
    <NavContext.Provider value={nav}>
      {ThumbnailStudio && loc.path === THUMBNAILS_PATH ? (
        <Suspense fallback={<p className="studio-loading">Loading…</p>}>
          <ThumbnailStudio />
        </Suspense>
      ) : BenchPage && loc.path === BENCH_PATH ? (
        <Suspense fallback={<p className="studio-loading">Loading…</p>}>
          <BenchPage />
        </Suspense>
      ) : isPlayground ? (
        <Suspense fallback={<p className="studio-loading">Loading…</p>}>
          <App />
        </Suspense>
      ) : (
        <Suspense fallback={<p className="studio-loading">Loading…</p>}>
          <StudioPage active />
        </Suspense>
      )}
    </NavContext.Provider>
  );
}
