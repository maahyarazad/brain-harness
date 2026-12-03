import { memo } from "react";
import { paletteColor, paletteOptionsFor } from "../../core/palettes.js";
import { knobId } from "./format.js";

function gradient(name) {
  const stops = [0, 0.25, 0.5, 0.75, 1].map((t) => paletteColor(name, t));
  return `linear-gradient(90deg, ${stops.join(", ")})`;
}

function PaletteKnob({ knob, value, onChange }) {
  const id = knobId(knob.key);
  return (
    <div className="knob">
      <label htmlFor={id}>{knob.label}</label>
      <div className="palette-row">
        <span className="palette-swatch" style={{ background: gradient(value) }} aria-hidden="true" />
        <select id={id} value={value} onChange={(e) => onChange(knob.key, e.target.value)}>
          {paletteOptionsFor(knob).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

export default memo(PaletteKnob);
