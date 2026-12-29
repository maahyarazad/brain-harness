# Contract: WebGL 2 additions to the shared GPU toolkit

**Implements**: spec FR-032, FR-034, FR-040, FR-044 (as the base they run on) · **Decisions**: research R21, R25 · **Code**: `web-client/src/studio/visualizations/_shared/gpu/` · **Extends**: [specs/005-…/contracts/gpu-toolkit.md](../../005-navier-stokes-fluid-performance/contracts/gpu-toolkit.md)

Added on 2026-12-12. Four additions. Each one is optional, and each needs WebGL 2. Existing modules and their GLSL ES 1.00 shaders are unaffected: without the new options, every function behaves exactly as before.

Revised on 2026-12-13 against the WebGL 2.0 specification (the latest Editor's Draft and 2.0.0):
- The read-back buffers get new storage before each write (§4). This fixes Chrome's repeated performance warning, "READ-usage buffer was written, then fenced, but written again before being read back", and the "too many errors" message that followed it.
- Targets have immutable storage on WebGL 2 (§6).
- The probe asks for `WEBGL_debug_renderer_info` only when `RENDERER` gives the fixed name (§1).

Later on 2026-12-13, for the fractals ([fractals-webgl2.md](fractals-webgl2.md)):
- `caps.floatBlend` reports `EXT_float_blend` (§1). The chaos game and the fern add points into a 32-bit float target, and WebGL 2 refuses to blend into one without the extension.
- Sampled targets (§7) hold float data for shaders on WebGL 2 without a float-rendering extension. The Mandelbrot and Julia reference orbits use them.

## 1. `caps.webgl2` (`context.js`)

- `capsOf()` adds `webgl2: version === 2`. `probeGpu()` returns it, and `openGpu(canvas, { need: ["webgl2"] })` works through the existing `need.every(…)` rule.
- When WebGL 1 is forced (`__VIZ_GL_VERSION__ = 1`, development and tests only), it is `false`.
- `caps.floatBlend` is true on WebGL 2 when `EXT_float_blend` is enabled and `caps.floatTarget` is true. Only then does blending into an `rgba32f` target work. Without the extension, WebGL 2 refuses such a draw (`INVALID_OPERATION`). It is false on WebGL 1 and when the probe fails, and `need: ["floatBlend"]` asks for it.
- `caps.renderer`, for the measurements, is `RENDERER`. Only when that is the fixed `"WebKit WebGL"` (Chrome, Safari) does the probe ask for `WEBGL_debug_renderer_info` and use `UNMASKED_RENDERER_WEBGL`. Firefox gives the real name as `RENDERER`, and logs a deprecation warning whenever a page asks for the extension.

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

- **On creation**:
  - Bind the target's framebuffer.
  - Take a pixel-pack buffer from a per-context pool of buffers keyed by byte size (`w·h·4·bytesPerChannel`), or create one.
  - Give it new storage with `bufferData(PIXEL_PACK_BUFFER, bytes, STREAM_READ)`.
  - Call `readPixels(x, y, w, h, RGBA, target.info.readType, 0)`, unbind `PIXEL_PACK_BUFFER`, then call `fenceSync(SYNC_GPU_COMMANDS_COMPLETE, 0)` and `flush()`.
  - Nothing may come between the new storage, the write and the fence.
- **`poll()`**: when `getSyncParameter(sync, SYNC_STATUS)` is `SIGNALED`, bind the buffer, call `getBufferSubData(PIXEL_PACK_BUFFER, 0, out)`, unbind, delete the fence, return the buffer to the pool, and return `out`. Otherwise return null.
- **Why new storage each time, and why right before the write.** Chrome keeps a shadow copy of a READ-usage buffer from each fence that follows a write to it, and it counts `bufferData` as a write.
  - A buffer written again while it still holds a copy logs "READ-usage buffer was written, then fenced, but written again before being read back" on every read-back. After about 250 of these, Chrome stops with "WebGL: too many errors, no more errors will be reported to the console for this context."
  - New storage drops the copy. Given when the buffer went back to the pool instead, it would be copied by the fence of the next read-back started in the same frame. The analyser reads several finished read-backs and then starts several new ones in one frame.
  - The usage stays `STREAM_READ`. The specification advises a `_READ` usage for buffers that are read back, and Firefox warns on `getBufferSubData` from a buffer with any other usage.
  - Measured on 2026-12-12 in Chromium 1255 on SwiftShader, 300 read-backs, 3 in flight. Old pattern: 255 warnings, then "too many errors", about 231 µs to start each read-back. New storage right before each write: no warnings, about 70–90 µs. Reading the data took about 0.4–0.5 ms in every variant.
- **Context loss**: every open handle becomes `lost`. The pool is dropped and rebuilt lazily after the restore (generation check, as for targets).
- On WebGL 1, `readbackAsync` throws `Asynchronous read-back needs WebGL 2.`
- The synchronous `readback()` and `finish()` are unchanged. The GLSL engine's self-test uses `readback()`.

## 6. Immutable targets (`targets.js`)

- On WebGL 2, a target's texture has immutable storage: `texStorage2D(TEXTURE_2D, 1, info.internal, w, h)`. The specification says `texStorage2D` "should be considered a preferred alternative to texImage2D". Data given at creation goes in with `texSubImage2D` and the format's upload type (`FLOAT` for a half-float target, as `upload()` already did).
- Until 2026-12-13, a half-float target created with float data passed `HALF_FLOAT` with a `Float32Array`. WebGL 2 refuses that, so the data was silently dropped. No module created one with data.
- `gpu.resize()` and `reallocate()` already made a new texture for a new size, so immutable storage changes nothing else. WebGL 1 keeps `texImage2D`.

## 7. Sampled targets (`targets.js`)

```js
const orbit = gpu.target({ w: 1024, h: rows, format: "rgba32f", sampled: true, data });
gpu.upload(orbit, next, region);   // as for any target
gpu.draw(prog, { uOrbit: orbit }, out);
```

- A sampled target is a texture that shaders read and the module uploads to, but that nothing renders into. It has no framebuffer: its `fbo` is null, `draw()` into it does nothing, and `readback()` and `readbackAsync()` throw `A sampled target has no framebuffer to read back.`
- On WebGL 2, any float texture can be sampled, so a sampled `rgba32f` or `rgba16f` target needs neither `EXT_color_buffer_float` nor `EXT_color_buffer_half_float`. Linear filtering of float textures still needs `OES_texture_float_linear` (`caps.linearFloat`). Without it the target falls back to nearest, as for any target.
- On WebGL 1, `sampled: true` throws `A sampled target needs WebGL 2.`
- Like every target, it is rebuilt empty after a context restore, and the module uploads its content again.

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
- Every read-back gives its pooled buffer new `STREAM_READ` storage just before the write, and fences just after it, with no other call in between. The test reads two read-backs, then starts two new ones, three times, then cancels two. It spies on `bufferData`, `readPixels` and `fenceSync`.
- A target of each format has immutable storage of one level. `resize(…, { keep: true })` gives a new immutable texture that keeps the picture.
- An `rgba16f` target created with a `Float32Array` holds that data.
- `caps.floatBlend`: three additive draws of [0.5, 1, 2, 4096] into an `rgba32f` target give exactly [1.5, 3, 6, 12288]. With WebGL 1 forced, the probe reports `floatBlend: false`.
- A sampled `rgba32f` target, made with `caps.floatTarget` switched off, holds its values bit for bit. A shader reads them with `texelFetch` and writes their bytes to an 8-bit target. It also holds a later `upload()` to a region. It has no framebuffer, and `readback()` and `readbackAsync()` throw. Without `sampled`, the same format throws.
- The renderer name comes from `RENDERER`. With `RENDERER` stubbed to a real name, the probe does not ask for `WEBGL_debug_renderer_info`.
- With WebGL 1 forced, `caps.webgl2` is false, `program(…, { glsl: 300 })` throws, and `readbackAsync` throws.
- After a dunes-style direct draw (a vertex array, transform feedback and rasterizer discard, then the restore rules above), a plain `draw()` of a known full-screen pass gives the same pixels as before.

`probe.gpu.test.js` records `webgl2`, `floatTarget`, `halfFloatTarget` and `MAX_TRANSFORM_FEEDBACK_INTERLEAVED_COMPONENTS` on the CI's SwiftShader. It fails if `webgl2` or `floatTarget` is false there, because the GLSL engine and dunes tests depend on them.
