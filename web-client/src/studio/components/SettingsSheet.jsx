import { useEffect, useRef } from "react";
import Icon from "./Icon.jsx";

/** Let go further down than this (px), and the panel closes. */
const CLOSE_AFTER_PX = 80;

/**
 * Presets and Settings (the children). On phones they are a panel that slides up from the bottom of the screen; on
 * wider screens the wrapper has no box of its own and they sit in the page (studio.css, specs/007 Story 8). It is not
 * modal: the picture above it stays usable.
 */
export default function SettingsSheet({ id, open, onClose, children }) {
  const ref = useRef(null);
  const closeRef = useRef(null);
  const from = useRef(null); // where the finger went down on the top bar, or null

  useEffect(() => {
    if (open) closeRef.current?.focus({ preventScroll: true });
  }, [open]);

  function slide(px) {
    ref.current.style.transition = px === null ? "" : "none";
    ref.current.style.transform = px === null ? "" : `translateY(${px}px)`;
  }

  function onPointerDown(e) {
    if (e.target.closest("button")) return;
    from.current = e.clientY;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  function onPointerMove(e) {
    if (from.current !== null) slide(Math.max(0, e.clientY - from.current));
  }

  function onPointerEnd(e) {
    if (from.current === null) return;
    const down = e.clientY - from.current;
    from.current = null;
    slide(null);
    if (e.type === "pointerup" && down > CLOSE_AFTER_PX) onClose();
  }

  function onKeyDown(e) {
    if (!open || e.key !== "Escape") return;
    e.stopPropagation();
    onClose();
  }

  return (
    <div ref={ref} id={id} className="settings-sheet" data-open={open} role={open ? "region" : undefined} aria-labelledby={open ? `${id}-title` : undefined} onKeyDown={onKeyDown}>
      <div className="sheet-head" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd}>
        <span id={`${id}-title`} className="sheet-title">
          <Icon name="settings" />
          Presets and settings
        </span>
        <button ref={closeRef} type="button" className="btn btn-quiet sheet-close" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="sheet-body">{children}</div>
    </div>
  );
}
