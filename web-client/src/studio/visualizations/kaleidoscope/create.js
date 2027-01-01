// create() and prepare() for the Kaleidoscope and Random's version of it: the graphics context, the renderer and the microphone, or a
// message without WebGL 2. It starts no audio: the Microphone button does.
import { openGpu } from "../_shared/gpu/index.js";
import { createUnsupported } from "../fluid/index.js";
import { createAudioController } from "../../audio/audioController.js";
import { createKaleidoscopeRenderer } from "./renderer.js";
import { createKaleidoscopeInstance } from "./instance.js";

let ahead = null;

/**
 * Compiles the shader once in the background, on a context of its own. Windows takes two seconds for it the first time a
 * browser sees it; the browser keeps the result, so create() needs a few milliseconds afterwards. Nothing depends on it:
 * if it fails, create() finds out again and says so.
 */
export function prepareKaleidoscope() {
  ahead ??= (async () => {
    const gpu = openGpu(document.createElement("canvas"), { need: ["webgl2"] });
    if (!gpu) return;
    try {
      await createKaleidoscopeRenderer(gpu, { width: 1, height: 1 }).compileAhead();
    } catch (err) {
      console.warn("Kaleidoscope: the graphics programs could not be built ahead.", err);
    } finally {
      gpu.dispose();
    }
  })();
  return ahead;
}

export function createKaleidoscope(canvas, config, ctx, { selfPaced = false, turns = [] } = {}) {
  const gpu = openGpu(canvas, { need: ["webgl2"], ctx });
  if (!gpu) return createUnsupported(canvas, ctx);
  const renderer = createKaleidoscopeRenderer(gpu, { width: canvas.width, height: canvas.height });
  try {
    renderer.compile();
  } catch (err) {
    console.warn("Kaleidoscope: the graphics programs could not be built.", err);
    gpu.dispose();
    ctx.requestRestart({ forceProcessor: true }); // a fresh canvas, and the message on it
    return createUnsupported(document.createElement("canvas"), ctx);
  }
  const controller = ctx.audio ?? createAudioController({ ctx });
  return createKaleidoscopeInstance({ config, ctx, renderer, controller, gpu, selfPaced, turns });
}
