// The ctx object handed to visualization modules (see contracts/visualization-module.md).
import { createRng } from "./rng.js";
import { paletteLut, paletteColor } from "./palettes.js";
import { runKernel } from "./workerPool.js";
import { progressive } from "./progressive.js";

export function createModuleContext({
  seed = 0,
  dpr = 1,
  onProgress = () => {},
  onNotice = () => {},
  onStats = () => {},
  onView = () => {},
  onInput = () => {},
  onValues = () => {},
  onOpen = () => {},
  onMessage = () => {},
  onRestart = () => {},
  onPlayRequest = () => {},
  onDetails = () => {},
  gpuForced = "auto",
} = {}) {
  const tasks = new Set();
  let disposed = false;

  function track(task) {
    tasks.add(task);
    const done = () => tasks.delete(task);
    task.promise.then(done, done);
    return task;
  }

  const ctx = {
    rng: createRng(seed),
    dpr,
    palette: paletteLut,
    color: paletteColor,
    runKernel(name, args, opts = {}) {
      return track(runKernel(name, args, { ...opts, onProgress: opts.onProgress }));
    },
    progressive(generator, opts = {}) {
      return track(progressive(generator, { onProgress: (p) => !disposed && onProgress(p), ...opts }));
    },
    reportProgress: (p) => !disposed && onProgress(p),
    reportNotice: (text) => !disposed && onNotice(text),
    reportStats: (stats) => !disposed && onStats(stats),
    /**
     * Extra details shown as their own small panel below the viewer's status line: `{ title, stats }`, or null to
     * hide it (specs/006-sync-audio-visual: the audio fluid's WebSocket requests and responses).
     */
    reportDetails: (details) => !disposed && onDetails(details && typeof details.title === "string" ? { title: details.title, ...details.stats } : null),
    setView: (view) => !disposed && onView(view),
    setInput: (input) => !disposed && onInput(input),
    setValues: (values) => !disposed && onValues(values),
    openVisualization: (vizId, config) => !disposed && onOpen(vizId, config),
    /** "off" makes openGpu() return null, so a module takes its processor path (specs/005 R2). */
    gpuForced: gpuForced === "off" ? "off" : "auto",
    /** A plain-language message over the canvas, with an optional action button. */
    showMessage(message) {
      if (disposed || typeof message?.text !== "string" || !message.text) return;
      onMessage({ ...message });
    },
    clearMessage: () => !disposed && onMessage(null),
    /** Ask the shell to mount a fresh canvas and create the instance again. */
    requestRestart: (options = {}) => !disposed && onRestart({ ...options }),
    /**
     * Ask the shell to start playing if it is paused (specs/006 contracts/audio-fluid-module.md §7):
     * a module calls it when the visitor deliberately starts something that moves, such as an audio source.
     */
    requestPlay: () => !disposed && onPlayRequest(),
    /** Resolves when no kernel or progressive task is pending. */
    async idle() {
      while (tasks.size) {
        await Promise.allSettled([...tasks].map((t) => t.promise));
      }
    },
  };

  return {
    ctx,
    dispose() {
      disposed = true;
      for (const t of tasks) t.cancel();
      tasks.clear();
    },
  };
}
