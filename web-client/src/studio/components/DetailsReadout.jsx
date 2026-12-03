import { memo, useSyncExternalStore } from "react";
import { StatsList } from "./StatsReadout.jsx";

/**
 * A module's extra details (ctx.reportDetails), shown as their own small panel below the viewer's status line:
 * for example the audio-reactive fluid's WebSocket requests and responses (specs/006-sync-audio-visual). Like
 * the stats readout it subscribes to its own store, so frequent updates redraw only this panel. It is not a live
 * region: it can change several times a second.
 */
function DetailsReadout({ store }) {
  const value = useSyncExternalStore(store.subscribe, store.get);
  if (!value) return null;
  const { title, ...stats } = value;
  return (
    <section className="viewer-details" aria-label={title}>
      <h3>{title}</h3>
      <StatsList stats={stats} />
    </section>
  );
}

export default memo(DetailsReadout);
