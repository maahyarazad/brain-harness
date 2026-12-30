// Android's Back button (specs/008-csharp-maui/contracts/app-bridge.md § Back): closes the first thing that is open, or
// tells the app that nothing was.
import { on, send } from "./bridge.js";
import { exitFullscreen } from "./fullscreen.js";

/** Full screen, then the last open dialog, then the settings panel. → whether something was open. */
export function closeOne() {
  if (document.querySelector(".app-fullscreen")) {
    exitFullscreen();
    return true;
  }
  const dialog = [...document.querySelectorAll("dialog[open]")].at(-1);
  if (dialog) {
    // What the browser does for Escape: the dialog may refuse, otherwise it closes
    if (dialog.dispatchEvent(new Event("cancel", { cancelable: true })) && dialog.isConnected) dialog.close?.();
    return true;
  }
  const panel = document.querySelector('.settings-sheet[data-open="true"]');
  if (panel) {
    panel.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    return true;
  }
  return false;
}

export function startBack() {
  return on("back", ({ id }) => {
    let handled = false;
    try {
      handled = closeOne();
    } finally {
      send({ t: "back.done", id, handled });
    }
  });
}
