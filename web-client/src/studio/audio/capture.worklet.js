// Audio capture for Sync Audio Visual (specs/006-sync-audio-visual/contracts/audio-client.md).
// Runs on the audio thread: mixes the input down to mono and hands it to the page in batches of
// 512 frames, each with the context frame of its first sample. No imports, no other logic:
// resampling, chunking and timing happen on the main thread, where they are tested.
//
// The node has one output that stays silent. It is connected to the destination through a muted gain,
// so every browser keeps processing it.

const BATCH = 512;

class SvaCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.batch = new Float32Array(BATCH);
    this.filled = 0;
    this.startFrame = 0;
  }

  process(inputs) {
    const input = inputs[0];
    const channels = input ? input.length : 0;
    if (!channels) return true; // nothing connected yet
    const frames = input[0].length;
    for (let i = 0; i < frames; i++) {
      if (this.filled === 0) this.startFrame = currentFrame + i;
      let sum = 0;
      for (let c = 0; c < channels; c++) sum += input[c][i];
      this.batch[this.filled++] = sum / channels;
      if (this.filled === BATCH) {
        const samples = this.batch;
        this.port.postMessage({ samples, startFrame: this.startFrame }, [samples.buffer]);
        this.batch = new Float32Array(BATCH);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor("sva-capture", SvaCaptureProcessor);
