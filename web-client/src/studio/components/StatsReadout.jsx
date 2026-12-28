import { memo, useRef, useSyncExternalStore } from "react";
import { MetricTiles, metricFields } from "./MetricTiles.jsx";

/**
 * The live counters a visualization reports ("generation", "comparisons"…), as tiles under the playback controls.
 * It subscribes to the store on its own, so a running animation redraws just this readout, not the viewer around
 * it (research R8).
 *
 * The fields (labels, units, tile widths) are laid out once for a set of counter names and kept while only the
 * values change, so the labels stay put (see MetricTiles).
 */
export { statLabel, statValue } from "./MetricTiles.jsx";

function StatsReadout({ store }) {
  const stats = useSyncExternalStore(store.subscribe, store.get);
  const shape = useRef(null);
  if (stats) {
    const keys = Object.keys(stats);
    // The same fields for as long as the names stay the same, so the labels never re-render.
    if (!shape.current || keys.join("|") !== shape.current.keys.join("|")) shape.current = { keys, fields: metricFields(keys, stats) };
  }
  if (!stats) return null;
  return <MetricTiles fields={shape.current.fields} values={stats} className="stats" />;
}

export default memo(StatsReadout);
