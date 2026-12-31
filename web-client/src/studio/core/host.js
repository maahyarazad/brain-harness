// What the studio asks of the program around it: saving files, the clipboard, the address in links. This is the website's
// version. The Windows and Android apps are built with src/app/host.js in its place, which exports the same names
// (specs/008-csharp-maui/contracts/app-web-build.md § host.js). No module-level side effects.

export const IN_APP = false;

/** The origin of links to share. */
export const shareOrigin = () => window.location.origin;

/**
 * Hands a file to the visitor. `message` says where it went or what went wrong; a browser shows its own downloads, so
 * here there is nothing to say. (The app also reports `onProgress(fraction)`.)
 * @returns {Promise<{ ok: boolean, message: string | null }>}
 */
export function saveFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke after the click has been handled; Safari needs a little time.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return Promise.resolve({ ok: true, message: null });
}

/** Rejects when the clipboard cannot be used. */
export const copyText = async (text) => navigator.clipboard.writeText(text);

/** null: the page's own file field is used. In the app: () => Promise<{ name, text } | null>. */
export const pickSettingsFile = null;

/** Keeps the screen on while something plays. Browsers are left alone. */
export function keepAwake() {}
