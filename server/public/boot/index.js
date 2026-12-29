// Entry of the loading screen. The server puts it in every page it sends (src/site/page.js),
// before the app's own scripts, so the screen starts before the app's code has downloaded.
// It is plain browser JavaScript, served as it is (no build step). The screen shows the
// percentage of the first screen's assets loaded; there is no animation.
import { startLoader } from "./loader.js";

startLoader({ assets: window.__BOOT_ASSETS__ ?? [] });
