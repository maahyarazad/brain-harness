// The app's version of src/studio/core/host.js: the same names, done by the app
// (specs/008-csharp-maui/contracts/app-bridge.md § Files and § Clipboard, picker, screen).
import { on, request, send } from "./bridge.js";

/** A multiple of 3, so that every piece but the last is base64 without padding. */
export const PIECE_BYTES = 786432;

const NOT_SAVED = {
  "no-space": "Not saved: there isn't enough free space on this device.",
  denied: "Not saved: the app may not save files. Allow it in the system's settings, then try again.",
  cancelled: "Not saved: it was cancelled.",
};

export const IN_APP = true;

export const shareOrigin = () => "https://visualization-playground.space";

function toBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(",") + 1));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * Sends the file to the app, one piece for each `file.next`. On Android, where messages are slow, a file of several
 * pieces goes through window.AppFiles instead, which returns when a piece is written.
 * @param {{ onProgress?: (fraction: number) => void, signal?: AbortSignal }} [options]
 * @returns {Promise<{ ok: boolean, message: string }>}
 */
export async function saveFile(blob, filename, { onProgress, signal } = {}) {
  if (signal?.aborted) return { ok: false, message: NOT_SAVED.cancelled };
  const { id, done } = request("file.start", { name: filename, type: blob.type, size: blob.size });
  const quick = blob.size > PIECE_BYTES ? window.AppFiles : undefined;
  const off = on("file.next", async ({ id: forId, index: asked }) => {
    if (forId !== id) return;
    try {
      for (let index = asked; index * PIECE_BYTES < blob.size; index++) {
        const from = index * PIECE_BYTES;
        const data = await toBase64(blob.slice(from, from + PIECE_BYTES));
        if (signal?.aborted) return;
        onProgress?.(from / blob.size);
        if (!quick) {
          send({ t: "file.piece", id, index, data });
          return; // until the next `file.next`
        }
        const error = quick.piece(id, index, data);
        if (error) throw new Error(error);
      }
      send({ t: "file.end", id });
    } catch {
      // The bytes cannot be read any more, or the app has ended the file and says why: then this changes nothing
      send({ t: "file.cancel", id });
    }
  });
  const cancel = () => send({ t: "file.cancel", id });
  signal?.addEventListener("abort", cancel);
  const result = await done;
  off();
  signal?.removeEventListener("abort", cancel);
  if (!result.ok) return { ok: false, message: NOT_SAVED[result.error] ?? "The file couldn't be saved." };
  onProgress?.(1);
  return { ok: true, message: result.where ? `Saved to ${result.where}.` : "Saved." };
}

export async function copyText(text) {
  const result = await request("copy", { text }).done;
  if (!result.ok) throw new Error(result.error);
}

export async function pickSettingsFile() {
  const result = await request("pick").done;
  if (result.ok) return { name: result.name, text: result.text };
  if (result.error === "cancelled") return null;
  throw new Error(result.error === "too-large" ? "That file is larger than 2 MB." : "That file couldn't be read.");
}

let awake = false;

export function keepAwake(on) {
  if (awake === Boolean(on)) return;
  awake = Boolean(on);
  send({ t: "awake", on: awake });
}
