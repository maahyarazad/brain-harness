// The website's section with the apps to download (specs/008-csharp-maui/spec.md, User Story 8). THE APPS MUST NOT CONTAIN
// IT: they are built with src/app/NoDownloads.jsx in its place, so everything about the downloads belongs into this file or
// into one that only this file imports. Which files there are says a list on the server, so that new ones need no deploy.
import { useEffect, useRef, useState } from "react";
import { downloadAddress, LIST_ADDRESS } from "../core/downloadAddress.js";
import "./downloads.css";

export const HAS_DOWNLOADS = true;
/** The text of the link in the header, and the section's heading. */
export const DOWNLOADS_LINK = "Get the app";
/** The GPL wants the way to the source beside the downloads. Each published version has its tag there (docs/app.md § Releasing). */
const SOURCE = "https://github.com/maahyarazad/visualization-playground";

const LABELS = { installer: "Download installer", zip: "Download ZIP", apk: "Download APK", dmg: "Download disk image" };

/** Oldest systems: specs/008-csharp-maui/contracts/build-and-packages.md § App. How to install: docs/app.md. */
const SYSTEMS = [
  {
    id: "windows",
    name: "Windows",
    needs: "Windows 10 (version 1809) or later, 64-bit",
    steps: [
      "Installer: open the file. It installs the app for you only, without an administrator, and adds it to the Start menu.",
      "ZIP: extract it, then open VisualizationPlayground.exe in the extracted folder. Nothing is installed.",
    ],
    warning: "Windows may say “Windows protected your PC”, because the app isn't signed by a publisher it knows. Choose More info, then Run anyway.",
    hash: "In PowerShell: Get-FileHash, a space, and the file's name.",
  },
  {
    id: "android",
    name: "Android",
    needs: "Android 7.0 or later, 64-bit ARM (almost every phone since 2017)",
    steps: ["Open the downloaded file and choose Install."],
    warning:
      "Android asks whether your browser may install apps, because this one doesn't come from a store: allow it. In Brazil, Indonesia, Singapore and Thailand, phones with Google's services refuse apps whose developer isn't registered with Google.",
  },
  {
    id: "mac",
    name: "Mac",
    needs: "macOS 14 or later, with an Apple or Intel processor",
    steps: ["Open the disk image and drag the app to Applications."],
    warning: "macOS stops the first start, because Apple hasn't checked the app. Go to System Settings, Privacy & Security, and choose Open Anyway.",
    hash: "In Terminal: shasum -a 256, a space, and the file's name.",
  },
];

/** The id of the visitor's system, or null when there is nothing for it or it is not known. */
function visitorSystem() {
  const name = `${navigator.userAgentData?.platform ?? ""} ${navigator.userAgent}`;
  if (/android/i.test(name)) return "android";
  if (/iphone|ipad|ipod/i.test(name)) return null;
  if (/windows/i.test(name)) return "windows";
  // An iPad calls itself a Mac, but no Mac has a touch screen
  if (/mac/i.test(name)) return navigator.maxTouchPoints > 1 ? null : "mac";
  return null;
}

/** Whether an entry of the list can be shown. A broken list must never make a link that leads somewhere else. */
const isFile = (f) =>
  SYSTEMS.some((system) => system.id === f?.system) &&
  Object.hasOwn(LABELS, f.kind) &&
  /^VisualizationPlayground-[0-9A-Za-z.-]+$/.test(f.name) &&
  /^\d+(\.\d+)*$/.test(f.version) &&
  Number.isInteger(f.bytes) &&
  /^[0-9a-f]{64}$/.test(f.sha256);

/** The files on the server. Without a list there are none; anything else that is not a list is an error. */
async function loadFiles(signal) {
  const answer = await fetch(LIST_ADDRESS, { signal });
  if (answer.status === 404) return [];
  if (!answer.ok) throw new Error(`status ${answer.status}`);
  return (await answer.json()).filter(isFile);
}

const megabytes = (bytes) => `${Math.round(bytes / 1e6)} MB`;

export default function Downloads() {
  const [files, setFiles] = useState(null); // null while they load
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const heading = useRef(null);
  useEffect(() => {
    const leaving = new AbortController();
    loadFiles(leaving.signal).then(setFiles, () => {
      if (!leaving.signal.aborted) setFailed(true);
    });
    return () => leaving.abort();
  }, [attempt]);

  const tryAgain = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
    heading.current.focus(); // the button goes away
  };

  const own = visitorSystem();
  const offered = SYSTEMS.map((system) => ({ ...system, files: files?.filter((f) => f.system === system.id) ?? [] })).filter((s) => s.files.length);
  offered.sort((a, b) => (b.id === own) - (a.id === own));
  let status = null;
  if (failed) status = "The list of downloads couldn't be loaded.";
  else if (!files) status = "Loading the list of downloads…";
  else if (!offered.length) status = "The apps can't be downloaded yet.";
  return (
    <section className="downloads" aria-labelledby="downloads-heading">
      <h2 id="downloads-heading" ref={heading} tabIndex={-1}>
        {DOWNLOADS_LINK}
      </h2>
      <p className="downloads-lede">All visualizations as an app. It works without a network, and analyses your microphone's sound on your device.</p>
      <p className="downloads-status" role="status">
        {status}
      </p>
      {failed && (
        <button type="button" className="btn" onClick={tryAgain}>
          Try again
        </button>
      )}
      {offered.length > 0 && (
        <>
          <ul className="downloads-list">
            {offered.map((system) => (
              <li key={system.id}>
                <SystemCard system={system} />
              </li>
            ))}
          </ul>
          <p className="muted">There is no download for iPhone and iPad. This website works there too.</p>
          <p>
            The app is free software under the <a href={`${SOURCE}/blob/main/LICENSE`}>GNU General Public License, version 3</a>. You can get its{" "}
            <a href={SOURCE}>source code on GitHub</a>.
          </p>
        </>
      )}
    </section>
  );
}

function SystemCard({ system }) {
  const { files } = system;
  return (
    <article className="download-card" aria-labelledby={`download-${system.id}`}>
      <h3 id={`download-${system.id}`}>{system.name}</h3>
      <p className="muted">
        {system.needs}. Version {files[0].version}.
      </p>
      <p className="download-files">
        {files.map((file, i) => (
          <a key={file.name} className={`btn${i === 0 ? " btn-primary" : ""}`} href={downloadAddress(file)}>
            {LABELS[file.kind]} ({megabytes(file.bytes)})
          </a>
        ))}
      </p>
      {system.steps.map((step) => (
        <p key={step}>{step}</p>
      ))}
      <p>{system.warning}</p>
      <details>
        <summary>Check the file (SHA-256)</summary>
        <p>A complete and unchanged file has this SHA-256. {system.hash}</p>
        <dl>
          {files.map((file) => (
            <div key={file.name}>
              <dt>{file.name}</dt>
              <dd>
                <code>{file.sha256}</code>
              </dd>
            </div>
          ))}
        </dl>
      </details>
    </article>
  );
}
