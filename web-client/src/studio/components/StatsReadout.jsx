import { memo, useSyncExternalStore } from "react";

/**
 * The live counters a visualization reports ("generation", "comparisons"…). It subscribes to the store
 * on its own, so a running animation redraws just this readout, not the viewer around it (research R8).
 */
function StatsReadout({ store }) {
  const stats = useSyncExternalStore(store.subscribe, store.get);
  if (!stats) return null;
  return <StatsList stats={stats} />;
}

/** Name/value pairs as a definition list ("generation 12", "requests sent 120"). A missing value shows a dash. */
export function StatsList({ stats }) {
  return (
    <dl className="stats">
      {Object.entries(stats).map(([k, v]) => (
        <div key={k}>
          <dt>{statLabel(k)}</dt>
          <dd>{statValue(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** "requestsSent" → "requests sent". */
export const statLabel = (key) => key.replace(/([A-Z])/g, " $1").toLowerCase();

/** A value as shown: a dash when missing, numbers with thousands separators. */
export const statValue = (v) => (v === null || v === undefined ? "—" : typeof v === "number" ? v.toLocaleString() : String(v));

export default memo(StatsReadout);
