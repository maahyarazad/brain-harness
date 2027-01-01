// The pictures of all visualizations with sound, beside or under the Studio's canvas
// (specs/010-studio-library-wiki/contracts/studio-stage.md §3). With a mouse and enough room they are a strip that slides
// over the right side of the picture when the mouse rests there; otherwise a row under it.
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { addressOf } from "../core/addresses.js";
import { follow } from "../core/links.js";

/** As wide as in studio.css (.strip). */
export const STRIP_PX = 200;
export const OPEN_AFTER_MS = 150;
export const CLOSE_AFTER_MS = 400;
const ENOUGH_ROOM_PX = 600;
const MOUSE = "(hover: hover) and (pointer: fine)";

/**
 * "strip" or "row", for the element the picture fills; it follows a turned phone and a mouse that is plugged in.
 * `present`: whether that element is on the page.
 */
export function useStripMode(areaRef, present = true) {
  const [mouse, setMouse] = useState(() => window.matchMedia?.(MOUSE).matches ?? false);
  const [roomy, setRoomy] = useState(false);
  useEffect(() => {
    const query = window.matchMedia?.(MOUSE);
    const onChange = () => setMouse(query.matches);
    query?.addEventListener?.("change", onChange);
    return () => query?.removeEventListener?.("change", onChange);
  }, []);
  useEffect(() => {
    const area = areaRef.current;
    if (!present || !area) return undefined;
    const measure = () => setRoomy(area.clientWidth >= ENOUGH_ROOM_PX);
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    return () => observer.disconnect();
  }, [areaRef, present]);
  return mouse && roomy ? "strip" : "row";
}

/**
 * @param {object} o
 * @param {object[]} o.entries the catalog's entries
 * @param {string} o.currentId
 * @param {"strip" | "row"} o.mode
 * @param {(entry: object) => void} o.onPick
 * @param {{ current: HTMLElement }} o.areaRef the element around the canvas; the strip has to be in it
 * @param {boolean} [o.disabled] it stays closed, and a click picks nothing (while recording)
 * @param {boolean} [o.still] without sliding ("Reduce motion")
 */
export default function PictureStrip({ entries, currentId, mode, onPick, areaRef, disabled = false, still = false }) {
  const id = useId();
  const strip = mode === "strip";
  const [open, setOpen] = useState(false);
  const shown = open && !disabled;
  const list = useRef(null);
  const nav = useRef(null);
  const timer = useRef(null); // { to, id }: about to open or close
  const mouseIn = useRef(false); // the mouse is over the strip, or was since it opened
  const now = useRef({});
  now.current = { open, disabled };

  const wait = useCallback((to, ms) => {
    if (timer.current?.to === to) return;
    clearTimeout(timer.current?.id);
    timer.current = null;
    if (to === null || to === now.current.open) return;
    timer.current = {
      to,
      id: setTimeout(() => {
        timer.current = null;
        if (to) {
          mouseIn.current = true; // only the mouse opens it after a while, and it may leave in one jump
          setOpen(true);
        } else close();
      }, ms),
    };
    // close() only uses refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Closes it. Whoever had the keyboard in it goes on in the picture. */
  function close() {
    wait(null);
    mouseIn.current = false;
    if (nav.current?.contains(document.activeElement)) areaRef.current?.querySelector("canvas")?.focus({ preventScroll: true });
    setOpen(false);
  }

  // The mouse is watched over the whole picture: closed, the strip lets everything through to the canvas.
  useEffect(() => {
    if (!strip) return undefined;
    const area = areaRef.current;
    const onMove = (e) => {
      if (e.pointerType !== "mouse") return;
      const { right, top, bottom } = area.getBoundingClientRect();
      const over = e.clientX >= right - STRIP_PX && e.clientX <= right && e.clientY >= top && e.clientY <= bottom;
      if (now.current.open) {
        if (over) {
          mouseIn.current = true;
          wait(null);
        } else if (mouseIn.current) wait(false, CLOSE_AFTER_MS);
        return;
      }
      // Not while something is drawn or dragged, and not over the canvas's own buttons, which would move away.
      const busy = now.current.disabled || e.buttons !== 0 || e.target.closest?.("button");
      if (over && !busy) wait(true, OPEN_AFTER_MS);
      else wait(null);
    };
    const onLeave = (e) => {
      if (e.pointerType !== "mouse") return;
      if (now.current.open && mouseIn.current) wait(false, CLOSE_AFTER_MS);
      else if (!now.current.open) wait(null);
    };
    const onDown = (e) => {
      if (now.current.open && !nav.current.contains(e.target)) close();
      else if (!now.current.open) wait(null);
    };
    area.addEventListener("pointermove", onMove);
    area.addEventListener("pointerleave", onLeave);
    area.addEventListener("pointerdown", onDown);
    return () => {
      wait(null);
      area.removeEventListener("pointermove", onMove);
      area.removeEventListener("pointerleave", onLeave);
      area.removeEventListener("pointerdown", onDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strip, areaRef, wait]);

  useEffect(() => {
    if (disabled || !strip) setOpen(false);
  }, [disabled, strip]);

  // The present one is in view. Only the list scrolls, never the page.
  useEffect(() => {
    const el = list.current;
    const item = el?.querySelector('[aria-current="true"]')?.parentElement;
    if (!item) return;
    if (strip) el.scrollTop = item.offsetTop - (el.clientHeight - item.offsetHeight) / 2;
    else el.scrollLeft = item.offsetLeft - (el.clientWidth - item.offsetWidth) / 2;
  }, [strip, shown, currentId]);

  function pick(entry) {
    if (disabled) return;
    onPick(entry);
    if (strip && !mouseIn.current) close();
  }

  return (
    <>
      {strip && !shown && !disabled && (
        <button
          type="button"
          className="strip-handle"
          aria-label="Show the visualizations"
          title="Show the visualizations"
          aria-expanded={false}
          aria-controls={id}
          onClick={() => {
            setOpen(true);
            nav.current.querySelector('[aria-current="true"], a')?.focus({ preventScroll: true });
          }}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
      )}
      <nav
        ref={nav}
        id={id}
        className={`strip strip-${mode}${strip && !shown ? " strip-closed" : ""}${still ? " strip-still" : ""}`}
        aria-label="Visualizations"
        onFocus={() => strip && !disabled && setOpen(true)}
        onBlur={(e) => {
          if (strip && !mouseIn.current && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
        }}
        onKeyDown={(e) => {
          if (!strip || e.key !== "Escape") return;
          e.stopPropagation();
          close();
        }}
      >
        <ul ref={list}>
          {entries.map((entry) => (
            <li key={entry.id}>
              <a href={addressOf(entry)} aria-current={entry.id === currentId ? "true" : undefined} aria-disabled={disabled || undefined} onClick={follow(() => pick(entry))}>
                <img src={`/thumbs/${entry.id}.webp`} alt="" width={320} height={240} decoding="async" draggable={false} />
                <span>{entry.name}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
