// The HTML pages the server sends: the client's built page with the loading screen put in.
// The loading screen is shown from the first byte, before any of the app's code has downloaded,
// and shows the percentage of the first screen's assets loaded (public/boot/).

export const LOADER_STYLE = `<style>
      #boot-loader {
        position: fixed;
        inset: 0;
        z-index: 1000;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        background: #f7f7f5;
        color: #1d1d1b;
        transition: opacity 0.3s;
      }
      #boot-status {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      #boot-percent {
        font: 14px system-ui, sans-serif;
        font-variant-numeric: tabular-nums;
      }
      .boot-loader--done {
        opacity: 0;
        pointer-events: none;
      }

      /* The spinner next to the percentage: Chrome's modern-web-guidance "Loading spinner"
         (developer.chrome.com/docs/modern-web-guidance/guides/ui-components/spinner). A native
         <progress> with no value (indeterminate), drawn as a ring with conic-gradient(). Sized for
         the 14px text beside it and coloured like the site (styles.css --accent and --border). */
      progress.loading-spinner:indeterminate::-webkit-progress-bar {
        display: none;
        background: none;
      }
      progress.loading-spinner:indeterminate::-webkit-progress-value {
        display: none;
        background: none;
      }
      progress.loading-spinner:indeterminate::-moz-progress-bar {
        display: none;
        background: none;
      }
      progress.loading-spinner:indeterminate::slider-fill {
        display: none;
        background: none;
      }
      @property --arc-start {
        syntax: "<angle>";
        inherits: false;
        initial-value: 0deg;
      }
      @property --arc-end {
        syntax: "<angle>";
        inherits: false;
        initial-value: 0deg;
      }
      /* Includes the dash animation only where @property is supported */
      @property --progress-dash-animation {
        syntax: "*";
        inherits: false;
        initial-value: , progress-dash 3s ease-in-out infinite;
      }
      progress.loading-spinner:indeterminate {
        --_from: calc(90deg + var(--arc-start, 0deg));
        --_to: calc(90deg + var(--arc-end, 158deg));
        --size: 18px;
        --thickness: 2px;
        --spinner-color: #4b5bd6;
        --track-color: #e2e0da;
        --spinner-duration: 1.5s;
        --_used-spinner-duration: var(--spinner-duration);
        position: relative;
        flex: none;
        width: var(--size);
        height: var(--size);
        margin: 0;
        padding: 0;
        border-radius: 50%;
        -webkit-appearance: none;
        appearance: none;
        background: conic-gradient(from var(--_from), var(--spinner-color) calc(var(--_to) - var(--_from)), transparent 0) var(--track-color);
        animation: progress-spin var(--_used-spinner-duration) linear infinite var(--progress-dash-animation, );
      }
      @supports (background-clip: border-area) {
        progress.loading-spinner:indeterminate {
          background-clip: border-area;
          border: var(--thickness) solid transparent;
          background-origin: border-box;
        }
      }
      @supports not (background-clip: border-area) {
        progress.loading-spinner:indeterminate {
          --clip-boundary: calc(100% - var(--thickness));
          -webkit-mask-image: radial-gradient(farthest-side, transparent var(--clip-boundary), black var(--clip-boundary));
          mask-image: radial-gradient(farthest-side, transparent var(--clip-boundary), black var(--clip-boundary));
          border: 0;
        }
      }
      @keyframes progress-spin {
        to {
          rotate: 1turn;
        }
      }
      @keyframes progress-dash {
        from {
          --arc-start: 0deg;
          --arc-end: 3deg;
        }
        50% {
          --arc-start: 100deg;
          --arc-end: 358deg;
        }
        to {
          --arc-start: 360deg;
          --arc-end: 363deg;
        }
      }

      @media (prefers-color-scheme: dark) {
        #boot-loader {
          background: #161615;
          color: #ececea;
        }
        progress.loading-spinner:indeterminate {
          --spinner-color: #8b97ff;
          --track-color: #3a3a37;
        }
      }
      @media (forced-colors: active) {
        /* Forced colours remove the gradient; keep it, drawn in system colours */
        progress.loading-spinner:indeterminate {
          forced-color-adjust: none;
          --spinner-color: CanvasText;
          --track-color: Canvas;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        /* Slower, not stopped, so it still reads as busy; the arc keeps a fixed length */
        progress.loading-spinner:indeterminate {
          --_used-spinner-duration: 6s;
          --progress-dash-animation: ;
          --arc-end: 158deg;
        }
      }
    </style>`;

export const LOADER_MARKUP = `<div id="boot-loader" role="status" aria-live="polite" aria-label="Loading">
      <div id="boot-status">
        <progress aria-label="Loading" class="loading-spinner"></progress>
        <span id="boot-percent">Loading assets 0%</span>
      </div>
    </div>`;

const MODULE_SCRIPT = '<script type="module"';

/** `<`-safe JSON for an inline script. */
const inlineJson = (value) => JSON.stringify(value).replace(/</g, "\\u003c");

/**
 * The client's page (`shell`) with the loading screen added: its styles in <head>, its markup
 * at the start of <body>, and its scripts (the list of first-screen assets, then /boot/index.js)
 * before the app's own module scripts.
 */
export function renderPage(shell, assets = []) {
  let html = shell;
  html = html.includes("</head>") ? html.replace("</head>", `  ${LOADER_STYLE}\n  </head>`) : LOADER_STYLE + html;
  html = /<body[^>]*>/.test(html) ? html.replace(/<body[^>]*>/, (m) => `${m}\n    ${LOADER_MARKUP}`) : LOADER_MARKUP + html;
  const scripts =
    (assets.length ? `<script>window.__BOOT_ASSETS__=${inlineJson(assets)}</script>\n    ` : "") +
    `<script type="module" src="/boot/index.js"></script>\n    `;
  const i = html.indexOf(MODULE_SCRIPT);
  return i < 0 ? html.replace("</body>", `${scripts}</body>`) : html.slice(0, i) + scripts + html.slice(i);
}
