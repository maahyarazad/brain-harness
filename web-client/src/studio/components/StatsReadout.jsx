import { memo, useRef, useSyncExternalStore } from "react";

/**
 * The live counters a visualization reports ("generation", "comparisons"…). It subscribes to the store
 * on its own, so a running animation redraws just this readout, not the viewer around it (research R8).
 *
 * The labels are static: a header row rendered once from the counters' names and never re-rendered while the
 * values change (StatsLabels is memoized on the names). Each update only loops over the values and rewrites
 * the cells under the labels, in fixed-width columns, so a value getting longer or shorter never moves a label
 * (specs/006-sync-audio-visual: values that change several times a second could not be read otherwise).
 */

/** "requestsSent" → "requests sent". */
export const statLabel = (key) => key.replace(/([A-Z])/g, " $1").toLowerCase();

/** A value as shown: a dash when missing, numbers with thousands separators. */
export const statValue = (v) => (v === null || v === undefined ? "—" : typeof v === "number" ? v.toLocaleString() : String(v));

const StatsLabels = memo(function StatsLabels({ keys }) {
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

function StatsReadout({ store }) {
  const stats = useSyncExternalStore(store.subscribe, store.get);
  const names = useRef([]);
  if (stats) {
    const keys = Object.keys(stats);
    // The same array for as long as the names stay the same, so the label row never re-renders.
    if (keys.join("|") !== names.current.join("|")) names.current = keys;
  }
  if (!stats) return null;
  const keys = names.current;
  return (
    <table className="stats">
      <StatsLabels keys={keys} />
      <tbody>
        <tr>
          {keys.map((k) => (
            <td key={k}>{statValue(stats[k])}</td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}

export default memo(StatsReadout);
