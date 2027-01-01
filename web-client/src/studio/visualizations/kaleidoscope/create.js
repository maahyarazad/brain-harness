// create() for the Kaleidoscope and Random's version of it: the graphics context, the renderer and the microphone, or a
// message without WebGL 2. It starts no audio: the Microphone button does.
import { openGpu } from "../_shared/gpu/index.js";
import { createUnsupported } from "../fluid/index.js";
import { createAudioController } from "../../audio/audioController.js";
import { createKaleidoscopeRenderer } from "./renderer.js";
import { createKaleidoscopeInstance } from "./instance.js";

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
