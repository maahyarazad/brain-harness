// Pipe output arrives in pieces that do not line up with spectra. This turns it back into whole frames.

/**
 * @param {number} frameBytes
 * @param {(frame: Buffer) => void} onFrame called once per whole frame, in order
 */
export function createReframer(frameBytes, onFrame) {
  let pending = Buffer.alloc(0);
  return {
    push(chunk) {
      const buf = pending.length ? Buffer.concat([pending, chunk]) : chunk;
      let off = 0;
      while (buf.length - off >= frameBytes) {
        onFrame(buf.subarray(off, off + frameBytes));
        off += frameBytes;
      }
      // Copy the remainder, so a large chunk is not kept alive by a few leftover bytes.
      pending = off < buf.length ? Buffer.from(buf.subarray(off)) : Buffer.alloc(0);
    },
    get pendingBytes() {
      return pending.length;
    },
  };
}
