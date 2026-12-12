# Contract: WebGL 2 additions to the shared GPU toolkit

**Implements**: spec FR-032, FR-034, FR-040, FR-044 (as the base they run on) · **Decisions**: research R21, R25 · **Code**: `web-client/src/studio/visualizations/_shared/gpu/` · **Extends**: [specs/005-…/contracts/gpu-toolkit.md](../../005-navier-stokes-fluid-performance/contracts/gpu-toolkit.md)

Added on 2026-12-12. Four additions. Each one is optional, and each needs WebGL 2. Existing modules and their GLSL ES 1.00 shaders are unaffected: without the new options, every function behaves exactly as before.

## 1. `caps.webgl2` (`context.js`)

- `capsOf()` adds `webgl2: version === 2`. `probeGpu()` returns it, and `openGpu(canvas, { need: ["webgl2"] })` works through the existing `need.every(…)` rule.
- When WebGL 1 is forced (`__VIZ_GL_VERSION__ = 1`, development and tests only), it is `false`.

## 2. GLSL ES 3.00 programs and transform feedback (`program.js`)

```js
gpu.program(name, fragment, {
  glsl: 300,                                   // new; default 100 (today's behaviour)
  vertex: DEFAULT_VERTEX_300,                  // new export; any GLSL ES 3.00 vertex shader may be given
  attributes: ["aPosition"],                   // as today: bound to locations 0, 1, …
  transformFeedback: { varyings: ["vOut0", "vOut1"], mode: "interleaved" }, // new; or mode "separate"
  uniformBlocks: { Frame: 0 },                 // new: block name → binding point, set after every link
});
```

- `uniformBlocks` calls `gl.uniformBlockBinding(program, gl.getUniformBlockIndex(program, name), binding)` for each entry right after linking, and again after a context restore. GLSL ES 3.00 has no `layout(binding = n)`, so a binding can only be set from JavaScript. A block that the compiler removed (index `INVALID_INDEX`) is skipped.

- With `glsl: 300`, both stages get this prefix. The fragment shader declares its own outputs (`out vec4 fragColor;`).

  ```glsl
  #version 300 es
  precision highp float;
  precision highp int;
  precision highp sampler2D;
  ```

  `MANUAL_FILTER` is never defined in this mode, because WebGL 2 filters half floats.
- `DEFAULT_VERTEX_300` is the full-screen triangle the toolkit already uses, written in GLSL ES 3.00, so `draw()` works unchanged:

  ```glsl
  in vec2 aPosition;
  out vec2 vUv;
  void main() { vUv = aPosition * 0.5 + 0.5; gl_Position = vec4(aPosition, 0.0, 1.0); }
  ```

- `transformFeedback` calls `gl.transformFeedbackVaryings(program, varyings, mode)` before `linkProgram`. It is ignored for `glsl: 100` and is an error there.
- The rules that already hold for programs still hold: the same name gives the same program and the first source wins, compiling happens lazily, the program is rebuilt after a context restore, and errors are readable with numbered source.
- On WebGL 1, `program(…, { glsl: 300 })` throws `Program "<name>" needs WebGL 2 (glsl: 300).` when the program is created, not at its first draw.

## 3. Blend mode `"under"` (`draw.js`)

```js
gpu.draw(prog, uniforms, target, { blend: "under" });
// gl.enable(BLEND); gl.blendFuncSeparate(ONE_MINUS_DST_ALPHA, ONE, ONE_MINUS_DST_ALPHA, ONE)
```

This writes premultiplied `src` under what the target already holds: `result = dst + src·(1 − dst.a)`. It is the blueprint's pass 7. The existing modes (`"alpha"`, `"add"`, none) are unchanged.

## 4. Asynchronous read-back (`index.js`)

```js
const handle = gpu.readbackAsync(target, { x, y, w, h } /* optional: the whole target */);
handle.poll()    // → typed array (Float32Array for float targets, Uint8Array for rgba8), or null while not ready; never blocks
handle.lost      // true if the context was lost before the data arrived (poll() then always returns null)
handle.cancel()  // releases the fence and returns the buffer to the pool
```

- **On creation**: bind the target's framebuffer and a pixel-pack buffer from a per-context pool, sized `w·h·4·bytesPerChannel`. Call `readPixels(x, y, w, h, RGBA, target.info.readType, 0)`, unbind `PIXEL_PACK_BUFFER`, then call `fenceSync(SYNC_GPU_COMMANDS_COMPLETE, 0)` and `flush()`.
- **`poll()`**: when `getSyncParameter(sync, SYNC_STATUS)` is `SIGNALED`, bind the buffer, call `getBufferSubData(PIXEL_PACK_BUFFER, 0, out)`, unbind, delete the fence, return the buffer to the pool, and return `out`. Otherwise return null.
- **Context loss**: every open handle becomes `lost`. The pool is dropped and rebuilt lazily after the restore (generation check, as for targets).
- On WebGL 1, `readbackAsync` throws `Asynchronous read-back needs WebGL 2.`
- The synchronous `readback()` and `finish()` are unchanged. The GLSL engine's self-test uses `readback()`.

## 5. Rules for modules that call `gpu.gl` directly

Some draws are outside `draw()`: the dunes' point draws, their transform feedback draws and their uniform blocks. For these, the toolkit gives a ready program:

```js
const glProgram = gpu.useProgram(prog, uniforms); // builds the program if needed (first use, or after a restore), makes it
                                                  // current, sets `uniforms` as draw() does (targets bound to texture units 0, 1, …),
                                                  // and returns the WebGLProgram; returns null while the context is lost
```

Before giving control back, a module MUST restore what `draw()` and the other modules expect:
- no vertex array object bound (`bindVertexArray(null)`);
- `RASTERIZER_DISCARD` disabled;
- no transform feedback bound, and no buffer on the `TRANSFORM_FEEDBACK_BUFFER` indexed bindings;
- no buffer bound to `PIXEL_PACK_BUFFER` or `PIXEL_UNPACK_BUFFER`;
- attribute arrays other than 0 disabled, with a divisor of 0.

Uniform buffers bound to binding points 0 and 1 may stay bound. Toolkit programs do not use uniform blocks.

Buffers for transform feedback and uniform blocks are made with the existing `gpu.buffer(data, { dynamic: true })`. Creating or updating a toolkit buffer leaves the `ARRAY_BUFFER` binding as it found it, because WebGL 2 refuses a transform feedback draw into a buffer that is also bound to another target. Before such a draw, a module still unbinds `ARRAY_BUFFER` if it bound the output buffer there itself. A buffer first bound as `ARRAY_BUFFER` may later be bound to `UNIFORM_BUFFER` or `TRANSFORM_FEEDBACK_BUFFER` in WebGL 2. After a restore they are rebuilt from their last CPU copy, which for particle state means zeros: every particle respawns.

## Tests

`toolkit.gpu.test.js` additions:
- A `glsl: 300` program writes a known value per `texelFetch`-addressed texel into an `rgba32f` target, and `readback()` returns it exactly.
- A transform feedback program writes `index × 2` into a buffer, and `getBufferSubData` returns it.
- A program declared with `uniformBlocks: { Frame: 0 }` reads a value from a uniform buffer bound with `bindBufferBase(UNIFORM_BUFFER, 0, …)`, before and after a context restore.
- `useProgram(prog, { uTex: target })` returns the WebGLProgram, makes it current and binds `target` to unit 0. While the context is lost, it returns null.
- `blend: "under"` over a half-transparent destination gives `dst + src·(1 − dst.a)` within 1/255.
- `readbackAsync` returns the same bytes as `readback()` within a few animation frames (one is usual). The test polls once per frame for up to 30 s rather than counting frames: when the whole GPU project runs, its files share one software renderer, and on 2026-12-12 a fence there took longer than 10 frames.
- After `WEBGL_lose_context.loseContext()`, an open handle's `poll()` returns null and `lost` is true. After the restore, a new handle works.
- With WebGL 1 forced, `caps.webgl2` is false, `program(…, { glsl: 300 })` throws, and `readbackAsync` throws.
- After a dunes-style direct draw (a vertex array, transform feedback and rasterizer discard, then the restore rules above), a plain `draw()` of a known full-screen pass gives the same pixels as before.

`probe.gpu.test.js` records `webgl2`, `floatTarget`, `halfFloatTarget` and `MAX_TRANSFORM_FEEDBACK_INTERLEAVED_COMPONENTS` on the CI's SwiftShader. It fails if `webgl2` or `floatTarget` is false there, because the GLSL engine and dunes tests depend on them.
