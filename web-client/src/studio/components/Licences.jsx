import { useEffect, useRef, useState } from "react";
import { LICENCES } from "../core/wording.js";

/** The parts of app/licences.txt: each title stands between two lines of 100 equals signs (app/licences.mjs). */
export function splitLicences(text) {
  const [intro, ...rest] = text.replaceAll("\r\n", "\n").split(/^={100}\n(.+)\n={100}\n/m);
  const parts = [];
  for (let i = 0; i < rest.length; i += 2) parts.push({ title: rest[i], text: rest[i + 1].replace(/^\n+|\s+$/g, "") });
  return { intro: intro.trim(), parts };
}

/** A small link that shows the licences of the libraries in the app. The website has no such text, and shows nothing. */
export default function Licences() {
  const [open, setOpen] = useState(false);
  if (!LICENCES) return null;
  return (
    <footer className="studio-footer">
      <button type="button" className="linklike" onClick={() => setOpen(true)}>
        Licences
      </button>
      {open && <LicencesDialog onClose={() => setOpen(false)} />}
    </footer>
  );
}

function LicencesDialog({ onClose }) {
  const [content, setContent] = useState(null);
  const [failed, setFailed] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const d = ref.current;
    if (!d || d.open) return;
    try {
      d.showModal();
    } catch {
      d.setAttribute("open", "");
    }
  }, []);

  useEffect(() => {
    let current = true;
    fetch(LICENCES)
      .then((answer) => {
        if (!answer.ok) throw new Error(`status ${answer.status}`);
        return answer.text();
      })
      .then((text) => current && setContent(splitLicences(text)))
      .catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
  }, []);

  return (
    <dialog ref={ref} className="dialog dialog-wide" aria-labelledby="licences-title" onCancel={onClose} onClose={onClose}>
      <h3 id="licences-title">Licences</h3>
      {failed && <p role="alert">The licences could not be read.</p>}
      {!failed && !content && <p className="muted">Loading…</p>}
      {content && (
        <div className="licences">
          <p>{content.intro}</p>
          {content.parts.map((part) => (
            <details key={part.title}>
              <summary>{part.title}</summary>
              <pre>{part.text}</pre>
            </details>
          ))}
        </div>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose}>
          Close
        </button>
      </div>
    </dialog>
  );
}
