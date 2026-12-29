import { Fragment, memo, useMemo } from "react";
import RangeKnob from "./knobs/RangeKnob.jsx";
import ChoiceKnob from "./knobs/ChoiceKnob.jsx";
import ToggleKnob from "./knobs/ToggleKnob.jsx";
import TextKnob from "./knobs/TextKnob.jsx";
import PaletteKnob from "./knobs/PaletteKnob.jsx";

const COMPONENTS = { range: RangeKnob, choice: ChoiceKnob, toggle: ToggleKnob, text: TextKnob, palette: PaletteKnob };

// Shared empty sets: a `new Set()` default parameter would be a new object on every render and
// defeat memo for the whole panel (specs/005 research R8).
const NONE = new Set();

/** The knobs that are visible for these values, grouped by their `group`, in order. */
function visibleGroups(module, values) {
  const visible = module.knobs.filter((k) => !k.hidden && (!k.when || k.when(values)));
  const groups = [];
  for (const k of visible) {
    const name = k.group ?? "";
    let g = groups.find((x) => x.name === name);
    if (!g) groups.push((g = { name, knobs: [] }));
    g.knobs.push(k);
  }
  return groups;
}

/** Whether any knob shows for these values. */
export const hasVisibleKnobs = (module, values) => visibleGroups(module, values).length > 0;

/**
 * `sweepable`: keys the sweep can move (empty while the sweep is off); `sweeping`: the ones it is
 * moving right now; `onToggleSweep(key, on)` switches one in or out of the sweep.
 * `onChange(key, value)` is handed straight to every knob, so one setting changing redraws only its own control.
 */
function KnobPanel({ module, values, onChange, onReset, sweeping = NONE, sweepable = NONE, onToggleSweep, children }) {
  const groups = useMemo(() => visibleGroups(module, values), [module, values]);
  // Nothing to set (the Kaleidoscope, Random): no empty panel with a Reset button that does nothing.
  if (!groups.length && !children) return null;
  return (
    <section className="panel knob-panel" aria-labelledby="knobs-heading">
      <div className="panel-head">
        <h3 id="knobs-heading">Settings</h3>
        <button type="button" className="btn btn-small" onClick={onReset}>
          Reset to defaults
        </button>
      </div>
      {groups.map((g) => (
        <fieldset key={g.name || "main"} className="knob-group">
          {g.name && <legend>{g.name}</legend>}
          {g.knobs.map((k) => {
            const C = COMPONENTS[k.type];
            if (!C) return null;
            const canSweep = sweepable.has(k.key) && onToggleSweep;
            const moving = sweeping.has(k.key);
            const knob = <C knob={k} value={values[k.key]} onChange={onChange} describedBy={moving ? `sweep-badge-${k.key}` : undefined} />;
            if (!canSweep) return <Fragment key={k.key}>{knob}</Fragment>;
            // The sweep can move this setting: say whether it does (FR-013), and let the user decide.
            return (
              <div key={k.key} className={moving ? "sweeping" : "sweepable"}>
                <label className="sweep-toggle">
                  <input type="checkbox" aria-label={`Sweep ${k.label}`} checked={moving} onChange={(e) => onToggleSweep(k.key, e.target.checked)} />
                  {moving ? (
                    <span className="sweep-badge" id={`sweep-badge-${k.key}`}>
                      ⟳ sweeping
                    </span>
                  ) : (
                    <span className="sweep-badge sweep-badge-off">Sweep this setting</span>
                  )}
                </label>
                {knob}
              </div>
            );
          })}
        </fieldset>
      ))}
      {sweepable.size > 0 && sweeping.size === 0 && (
        <p className="knob-help" role="status">
          Tick at least one setting to sweep.
        </p>
      )}
      {children}
    </section>
  );
}

export default memo(KnobPanel);
