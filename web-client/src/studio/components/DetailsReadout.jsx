import { memo, useRef, useSyncExternalStore } from "react";
import { MetricTiles, metricFields } from "./MetricTiles.jsx";

/**
 * A module's extra details (ctx.reportDetails), shown as their own panel: a title, an optional one-line note that
 * says what the numbers are, and the values as tiles. For example the Sync Audio Visual "Microphone" panel under the
 * playback controls and its "WebSocket /fft (PCM)" panel below the status line (specs/006-sync-audio-visual,
 * audio/audioController.js).
 *
 * The labels are static: the fields are laid out once for a title and a set of names and kept while the values
 * change, so only the values are rewritten (see MetricTiles). The panel subscribes to its own store, so updates
 * redraw only this panel; it is not a live region, as it can change several times a second.
 *
 * Once a module has shown details the panel stays: when they are cleared (null, or while the instance restarts)
 * every value shows a dash. A module that never reports details gets no panel.
 */
function DetailsReadout({ store }) {
  const value = useSyncExternalStore(store.subscribe, store.get);
  const shape = useRef(null);
  if (value) {
    const keys = Object.keys(value).filter((k) => k !== "title" && k !== "note");
    const note = typeof value.note === "string" ? value.note : null;
    const s = shape.current;
    const changed = !s || s.title !== value.title || s.note !== note || s.keys.join("|") !== keys.join("|");
    if (changed) shape.current = { title: value.title, note, keys, fields: metricFields(keys, value) };
  }
  const s = shape.current;
  if (!s) return null;
  return (
    <section className="viewer-details" aria-label={s.title}>
      <div className="metrics-head">
        <h3>{s.title}</h3>
        {s.note && <p className="metrics-note">{s.note}</p>}
      </div>
      <MetricTiles fields={s.fields} values={value} />
    </section>
  );
}

export default memo(DetailsReadout);
