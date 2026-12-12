import { memo, useMemo, useRef, useSyncExternalStore } from "react";
import { statLabel, statValue } from "./StatsReadout.jsx";

/**
 * A module's extra details (ctx.reportDetails), shown as their own small panel below the viewer's status line:
 * for example the Sync Audio Visual "Analysis" panel: which engine analyses the sound, and how many spectra each made
 * (specs/006-sync-audio-visual, audio/audioController.js).
 *
 * The labels are static: a header row rendered once from the fields the module reports, and never re-rendered
 * while the values change (DetailsLabels is memoized on the field list). Each update only loops over the values
 * and rewrites the value cells under them. The table's columns have fixed widths, so a value getting longer or
 * shorter never moves a label. The panel subscribes to its own store, so updates redraw only the values; it is
 * not a live region, as it can change several times a second.
 *
 * Once a module has shown details the panel stays: when they are cleared (null, or while the instance
 * restarts) every value shows a dash. A module that never reports details gets no panel.
 */

const DetailsLabels = memo(function DetailsLabels({ keys }) {
  return (
    <thead>
      <tr>
        {keys.map((k) => (
          <th key={k} scope="col">
            {statLabel(k)}
          </th>
        ))}
      </tr>
    </thead>
  );
});

function DetailsReadout({ store }) {
  const value = useSyncExternalStore(store.subscribe, store.get);
  const shape = useRef(null);
  if (value) {
    const keys = Object.keys(value).filter((k) => k !== "title");
    const changed = !shape.current || shape.current.title !== value.title || shape.current.keys.join("|") !== keys.join("|");
    if (changed) shape.current = { title: value.title, keys };
  }
  const fields = shape.current;
  // The same array for as long as the fields stay the same, so the label row never re-renders.
  const keys = useMemo(() => fields?.keys ?? [], [fields]);
  if (!fields) return null;
  return (
    <section className="viewer-details" aria-label={fields.title}>
      <h3>{fields.title}</h3>
      <table className="details-table">
        <DetailsLabels keys={keys} />
        <tbody>
          <tr>
            {keys.map((k) => (
              <td key={k}>{statValue(value ? value[k] : null)}</td>
            ))}
          </tr>
        </tbody>
      </table>
    </section>
  );
}

export default memo(DetailsReadout);
