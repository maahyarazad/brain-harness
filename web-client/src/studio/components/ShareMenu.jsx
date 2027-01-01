import { memo, useEffect, useRef, useState } from "react";
import { encodeConfig, buildShareUrl } from "../core/shareLink.js";
import { downloadPng, exportSaved, downloadBlob } from "../core/exportFile.js";
import { copyText } from "../core/host.js";
import { RECORD_HIDDEN } from "../core/wording.js";
import { canRecordVideo, startRecording, videoFilename } from "../core/videoRecorder.js";
import Icon from "./Icon.jsx";

/** The first time, a browser's video encoder needs a second or two before it gives anything. */
const TOO_SHORT = "That was too short for a video. Let it record for a few seconds.";
const MAX_SECONDS = 60;

function formatElapsed(s) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * recordable: the visualization changes over time (animated or interactive).
 * onRecordStart: called when recording starts (the viewer starts playback).
 * onRecordingChange: called with true while it records, and with false afterwards, also when this menu goes away.
 * active: false while the studio is hidden; an active recording is then cancelled.
 */
function ShareMenu({ module, config, canvasRef, vizId, name, recordable = false, onRecordStart, onRecordingChange, active = true }) {
  const [message, setMessage] = useState(null);
  const [fallbackUrl, setFallbackUrl] = useState(null);
  const [elapsed, setElapsed] = useState(null); // null when not recording
  const [canRecord, setCanRecord] = useState(false);
  const recording = useRef(null);

  const isRecording = elapsed !== null;
  useEffect(() => {
    if (!isRecording) return undefined;
    onRecordingChange?.(true);
    return () => onRecordingChange?.(false);
  }, [isRecording, onRecordingChange]);

  // The canvas exists after the first render, so check support then.
  useEffect(() => {
    setCanRecord(recordable && canRecordVideo(canvasRef.current));
  }, [recordable, canvasRef]);

  function cancelRecording(why) {
    const rec = recording.current;
    if (!rec) return;
    recording.current = null;
    setElapsed(null);
    rec.cancel();
    if (why) setMessage(why);
  }

  // Leaving the visualization (unmount), hiding the studio, or hiding the tab
  // cancels a recording without a download.
  useEffect(() => () => cancelRecording(), []);
  useEffect(() => {
    if (!active) cancelRecording("Recording cancelled.");
  }, [active]);
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") cancelRecording(RECORD_HIDDEN);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  /** Where a file went, or what went wrong (the app only: a browser shows its downloads itself). */
  const tell = (result) => {
    if (result?.message) setMessage(result.message);
  };

  /** Saves a video. The app tells how far it is, in steps of 10% so that screen readers can keep up. */
  function save(result, before = "") {
    if (!result) return null;
    if (!result.blob.size) return { message: TOO_SHORT };
    const onProgress = (fraction) => setMessage(`${before}Saving… ${Math.floor(fraction * 10) * 10}%`);
    return downloadBlob(result.blob, videoFilename(vizId, result.ext), { onProgress });
  }

  async function toggleRecording() {
    if (recording.current) {
      const rec = recording.current;
      recording.current = null;
      setElapsed(null);
      const saved = await save(await rec.stop());
      setMessage(saved?.message ?? "Video saved.");
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      recording.current = startRecording(canvas, {
        maxSeconds: MAX_SECONDS,
        onTick: (s) => setElapsed(s),
        onLimit: (result) => {
          recording.current = null;
          setElapsed(null);
          const limit = `Recording stopped at the ${MAX_SECONDS}-second limit.`;
          const saving = save(result, `${limit} `);
          setMessage(limit);
          saving?.then((saved) => saved?.message && setMessage(`${limit} ${saved.message}`));
        },
      });
    } catch (err) {
      setMessage(err.message);
      return;
    }
    setElapsed(0);
    setMessage(null);
    onRecordStart?.();
  }

  async function copyLink() {
    setFallbackUrl(null);
    const r = await encodeConfig(module, config);
    if (!r.ok) {
      setMessage(r.reason);
      return;
    }
    const url = buildShareUrl(vizId, r.payload);
    try {
      await copyText(url);
      setMessage("Link copied.");
    } catch {
      setFallbackUrl(url);
      setMessage("Copy the link below.");
    }
  }

  return (
    <div className="share" role="group" aria-label="Share and export">
      <button type="button" className="btn tool-btn" onClick={copyLink}>
        <Icon name="link" />
        Copy link
      </button>
      <button type="button" className="btn tool-btn" onClick={async () => canvasRef.current && tell(await downloadPng(canvasRef.current, vizId))}>
        <Icon name="image" />
        Download image
      </button>
      <button type="button" className="btn tool-btn" onClick={async () => tell(await exportSaved([{ name, config }]))}>
        <Icon name="settings" />
        Export settings
      </button>
      {canRecord && (
        <button type="button" className={`btn tool-btn${elapsed !== null ? " recording" : ""}`} aria-pressed={elapsed !== null} onClick={toggleRecording}>
          {elapsed === null ? (
            <>
              <Icon name="record" />
              Record video
            </>
          ) : (
            <>
              <span className="rec-dot" aria-hidden="true" />
              Stop recording · {formatElapsed(elapsed)}
            </>
          )}
        </button>
      )}
      {message && (
        <span className="share-msg" role="status">
          {message}
        </span>
      )}
      {fallbackUrl && (
        <input className="share-url" readOnly value={fallbackUrl} aria-label="Share link" onFocus={(e) => e.target.select()} />
      )}
    </div>
  );
}

export default memo(ShareMenu);
