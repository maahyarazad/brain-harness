// The processor path of the Mandelbrot and Julia renderer (escapeView.js has the passes and the interaction): the
// kernel (kernel.js) in the worker pool, the colors in the page, and the pictures as off-screen 2D canvases drawn
// onto the canvas with drawImage.
import { escapeBand } from "./kernel.js";
import { registerKernel, poolSize } from "../../core/workerPool.js";
import { BG, BG_RGB } from "../_shared/instance.js";
import { clear } from "../_shared/draw.js";

registerKernel("escapeBand", escapeBand);

function makeBuffer(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** values(): the current settings (read when a chunk is colored, as before the GPU path existed). */
export function createEscapeCpu(canvas, ctx, { values }) {
  const g = canvas.getContext("2d");
  const lowBuf = makeBuffer(1, 1);
  const fullBuf = makeBuffer(1, 1);

  function colorize(counts, img, offset) {
    const { iterations, palette, smooth } = values();
    const lut = ctx.palette(palette);
    const d = img.data;
    const logMax = Math.log(iterations + 1);
    for (let i = 0; i < counts.length; i++) {
      const v = counts[i];
      const p = (offset + i) * 4;
      if (v < 0) {
        d[p] = BG_RGB[0]; d[p + 1] = BG_RGB[1]; d[p + 2] = BG_RGB[2];
      } else {
        let t = smooth ? Math.log(v + 1) / logMax : v / iterations;
        t = Math.sqrt(Math.min(1, t));
        const k = Math.round(t * 255) * 3;
        d[p] = lut[k]; d[p + 1] = lut[k + 1]; d[p + 2] = lut[k + 2];
      }
      d[p + 3] = 255;
    }
  }

  return {
    /**
     * Computes a pass, split into one row chunk per worker. Resolves with a picture record, or rejects if cancelled.
     * pass: { x0, y0, dx, pw, ph, maxIter, smooth, juliaC }
     */
    runPass(pass, onChunk) {
      const { x0, y0, dx, pw, ph, maxIter, smooth, juliaC } = pass;
      const chunks = Math.max(1, Math.min(poolSize(), ph));
      const rowsPer = Math.ceil(ph / chunks);
      const img = g.createImageData(pw, ph);
      const tasks = [];
      for (let rowStart = 0; rowStart < ph; rowStart += rowsPer) {
        const t = ctx.runKernel("escapeBand", {
          x0, y0, dx, width: pw, rowStart, rowEnd: Math.min(ph, rowStart + rowsPer),
          maxIter, smooth, juliaC,
        });
        tasks.push(t);
      }
      let done = 0;
      const promise = Promise.all(
        tasks.map((t) =>
          t.promise.then((band) => {
            colorize(band.counts, img, band.rowStart * pw);
            done++;
            onChunk?.(done / tasks.length);
          })
        )
      ).then(() => ({ img, x0, y0, dx, pw, ph }));
      promise.catch(() => {});
      return { promise, cancel: () => tasks.forEach((t) => t.cancel()) };
    },

    /** Keeps a finished picture as a screen source: the preview's or the sharp one's buffer. */
    keep(pic, full) {
      const buf = full ? fullBuf : lowBuf;
      if (buf.width !== pic.pw || buf.height !== pic.ph) {
        buf.width = pic.pw;
        buf.height = pic.ph;
      }
      buf.getContext("2d").putImageData(pic.img, 0, 0);
      return buf;
    },

    /** Draws the best finished picture mapped onto the current view, in one call. */
    show(best, cur) {
      clear(g, BG);
      if (!best) return;
      const s = best.dx / cur.dx;
      const left = (best.x0 - cur.x0) / cur.dx;
      const top = (cur.y0 - best.y0) / cur.dx;
      const { width: bw, height: bh } = best.source;
      if (s === 1 && left === 0 && top === 0) {
        g.drawImage(best.source, 0, 0);
        return;
      }
      g.imageSmoothingEnabled = true;
      g.drawImage(best.source, 0, 0, bw, bh, left, top, bw * s, bh * s);
    },

    destroy() {},
  };
}
