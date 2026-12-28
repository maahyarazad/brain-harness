import { memo } from "react";
import { SPEEDS } from "../core/loop.js";
import Icon from "./Icon.jsx";

function PlaybackBar({ playing, speed, onPlay, onPause, onStep, onSpeed, onReset }) {
  return (
    <div className="playback" role="group" aria-label="Playback">
      <button
        type="button"
        className="btn btn-primary play-btn"
        aria-pressed={playing}
        onClick={playing ? onPause : onPlay}
        title={playing ? "Pause (Space)" : "Play (Space)"}
      >
        <Icon name={playing ? "pause" : "play"} />
        {playing ? "Pause" : "Play"}
      </button>
      <button type="button" className="btn tool-btn" onClick={onStep} disabled={playing} title="Step one frame (.)">
        <Icon name="step" />
        Step
      </button>
      <label className="speed">
        <span>Speed</span>
        <select value={speed} onChange={(e) => onSpeed(Number(e.target.value))}>
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}×
            </option>
          ))}
        </select>
      </label>
      {onReset && (
        <button type="button" className="btn tool-btn" onClick={onReset} title="Restart (R)">
          <Icon name="restart" />
          Restart
        </button>
      )}
    </div>
  );
}

export default memo(PlaybackBar);
