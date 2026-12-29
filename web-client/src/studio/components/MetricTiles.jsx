import { memo } from "react";

/**
 * Live numbers as tiles: a label on top and the value under it, in a grid whose columns depend only on the space
 * available, so a value getting longer or shorter never moves a label (specs/006-sync-audio-visual: values that
 * change several times a second could not be read otherwise). Used by the status line's counters (StatsReadout) and
 * by a module's details panels (DetailsReadout).
 *
 * The labels are static: each is a memoized element that renders once for its field and is never redrawn while
 * the values change; an update only rewrites the values.
 */

/** "requestsSent" → "requests sent". */
export const statLabel = (key) => key.replace(/([A-Z])/g, " $1").toLowerCase();

/** A value as shown: a dash when missing, numbers with thousands separators. */
export const statValue = (v) => (v === null || v === undefined ? "—" : typeof v === "number" ? v.toLocaleString() : String(v));

/** Units carried by the end of a key, and the word that tells a timed value from a count of the same name. */
const UNITS = [{ suffix: "Ms", unit: "ms", qualifier: "time" }];

/** A number as a module may format it: "0.42", "1,024", "1.5e-3", "2.31×", "12%", "1.2 s". */
const NUMBER = /^\s*[-+−]?[\d.,]+(?:e[-+]?\d+)?\s*(?:×|%|s|ms|px)?\s*$/i;

/** A word or phrase rather than a number ("not connected", "Sorting"), seen when the fields are first laid out. */
const isText = (v) => typeof v === "string" && v.trim() !== "" && !NUMBER.test(v);

/**
 * How to show each key: its label, its unit, and whether its value is text, and long text that takes two tiles.
 * "latencyMs" becomes "latency" in ms. When that leaves a label another key already has ("waiting" and
 * "waitingMs"), the timed one is called "waiting time".
 * @param {string[]} keys in the order the module reported them
 * @param {object} [sample] the values that came with the keys
 */
export function metricFields(keys, sample = {}) {
  const labels = new Set(keys.map(statLabel));
  return keys.map((key) => {
    let label = statLabel(key);
    let unit = null;
    const u = UNITS.find((x) => key.length > x.suffix.length && key.endsWith(x.suffix));
    if (u) {
      const base = statLabel(key.slice(0, -u.suffix.length));
      label = labels.has(base) ? `${base} ${u.qualifier}` : base;
      unit = u.unit;
    }
    const v = sample?.[key];
    const text = isText(v);
    return { key, label, unit, text, wide: text && v.length > 12 };
  });
}

const MetricLabel = memo(function MetricLabel({ label }) {
  return <dt>{label}</dt>;
});

/** The tiles for `fields` (from metricFields), showing `values` (null: every value a dash). */
export function MetricTiles({ fields, values, className = "" }) {
  return (
    <dl className={`metrics${className ? ` ${className}` : ""}`}>
      {fields.map((f) => {
        const v = values ? values[f.key] : null;
        const missing = v === null || v === undefined;
        return (
          <div key={f.key} className={`metric${f.text ? " metric-text" : ""}${f.wide ? " metric-wide" : ""}`}>
            <MetricLabel label={f.label} />
            <dd>
              <span className="metric-value">{statValue(v)}</span>
              {f.unit && !missing && <span className="metric-unit"> {f.unit}</span>}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
