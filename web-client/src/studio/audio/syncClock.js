// Maps each spectrum to the moment its audio was captured, and decides when the picture should show it
// (specs/006-sync-audio-visual/research.md R11, contracts/audio-client.md). Since 2026-12-12 the spectra come from
// the browser's own analysis (research R19, R22): there is no network, so the file-mode delay starts at 0.12 s,
// and the only drops are the analyser's safety valve (noteDropped({ frames })). The server-drop paths stay for tests.
//
// fft.c starts with half a window of zeros and takes `hopSize` new samples per frame, so the centre of
// frame f's window is stream sample f·hop (with N = 2·hop) and its last sample is f·hop + hop.
//
// "Client samples" count every server-rate sample the page produced for the stream, sent or not.
// "Server samples" count only those the analysis received. Drops (local, or reported by the server)
// are recorded so the two can be converted. Times are AudioContext seconds and are always passed in:
// the clock never reads one itself.

const LATE_WINDOW_S = 1;
const LATE_FRACTION = 0.05;
const MIN_FRAMES_FOR_RAISE = 20;
const DELAY_MARGIN_S = 0.05;
const CATCH_UP_S = 0.5;

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[i];
}

/**
 * @param {{ mode: "file" | "mic", sampleRate: number, fftSize: number, hopSize: number,
 *           timeOffset?: number, initialDelay?: number, maxDelay?: number, onDelayChange?: (d: number) => void }} o
 */
export function createSyncClock({
  mode,
  sampleRate,
  fftSize,
  hopSize,
  timeOffset = 0,
  initialDelay = 0.12,
  maxDelay = 1.0,
  onDelayChange = () => {},
}) {
  if (mode !== "file" && mode !== "mic") throw new Error(`unknown mode ${mode}`);
  const anchors = []; // { s: client sample, t: context time }, in order
  const drops = []; // { at: server sample position, amount: samples }
  let clientSamples = 0;
  let droppedTotal = 0;
  let framesReceived = 0;
  let delay = mode === "file" ? initialDelay : 0;
  let recent = []; // { arrival, lateness, latency }

  const serverGiven = () => clientSamples - droppedTotal;

  function droppedBefore(serverPos) {
    let sum = 0;
    for (const d of drops) if (d.at <= serverPos) sum += d.amount;
    return sum;
  }

  /** Context time at which client sample `s` was captured. */
  function captureTime(s) {
    if (!anchors.length) return NaN;
    let a = anchors[0];
    for (const x of anchors) {
      if (x.s <= s) a = x;
      else break;
    }
    return a.t + (s - a.s) / sampleRate;
  }

  function dueTime(meta) {
    return mode === "file" ? meta.centreTime + delay : meta.arrival;
  }

  function prune(now) {
    recent = recent.filter((r) => r.arrival > now - LATE_WINDOW_S);
  }

  function maybeRaiseDelay(now) {
    if (mode !== "file") return;
    prune(now);
    if (recent.length < MIN_FRAMES_FOR_RAISE) return;
    const late = recent.filter((r) => r.lateness > 0);
    if (late.length / recent.length <= LATE_FRACTION) return;
    const p95 = percentile(late.map((r) => r.lateness).sort((x, y) => x - y), 0.95);
    const next = Math.min(maxDelay, delay + p95 + DELAY_MARGIN_S);
    if (next > delay) {
      delay = next;
      recent = [];
      onDelayChange(delay);
    }
  }

  return {
    mode,
    /** Records that client sample `clientSamples` (the next one) is captured at context time `t`. */
    anchor(t) {
      const last = anchors.at(-1);
      if (last && last.s === clientSamples) last.t = t;
      else anchors.push({ s: clientSamples, t });
    },
    start(t0) {
      this.anchor(t0);
    },
    noteSent(n) {
      clientSamples += n;
    },
    /** `samples`: dropped before analysis (locally or by the server). `frames`: spectra the server skipped. */
    noteDropped({ samples = 0, frames = 0, where = "local" } = {}) {
      if (samples > 0) {
        // A local drop happens at a known position; a server-reported one is placed where the next frame starts.
        const at = where === "local" ? serverGiven() - samples : framesReceived * hopSize;
        drops.push({ at, amount: samples });
        droppedTotal += samples;
      }
      if (frames > 0) framesReceived += frames;
    },
    /**
     * Accounts for the next spectrum, which arrived at context time `arrival` (the time being heard: due times
     * are compared with it). `renderNow` is the same moment on the clock the audio was captured on (the
     * context's currentTime), which runs ahead of what is heard by the output latency: the latency is measured
     * with it, so it is never negative.
     */
    nextFrame(arrival, renderNow = arrival) {
      const index = framesReceived++;
      const centreServer = index * hopSize;
      const centre = centreServer + droppedBefore(centreServer);
      const meta = {
        index,
        timestamp: timeOffset + centre / sampleRate,
        centreTime: captureTime(centre),
        windowEndTime: captureTime(centre + hopSize),
        arrival,
      };
      meta.dueTime = dueTime(meta);
      const lateness = mode === "file" ? arrival - meta.dueTime : 0;
      meta.late = lateness > 0;
      recent.push({ arrival, lateness, latency: renderNow - meta.windowEndTime });
      if (mode === "file") maybeRaiseDelay(arrival);
      else prune(arrival);
      return meta;
    },
    /**
     * Removes and returns the items of `queue` (ordered by frame, each `{ meta }`) that are due at `now`.
     * Frames more than 0.5 s overdue collapse to the newest of them, so a tab returning from the
     * background catches up with the sound instead of replaying the backlog.
     */
    takeDue(now, queue) {
      let n = 0;
      while (n < queue.length && dueTime(queue[n].meta) <= now) n++;
      if (!n) return [];
      const due = queue.splice(0, n);
      const overdue = due.filter((it) => now - dueTime(it.meta) > CATCH_UP_S);
      if (overdue.length > 1) {
        const keep = new Set([overdue.at(-1)]);
        return due.filter((it) => keep.has(it) || now - dueTime(it.meta) <= CATCH_UP_S);
      }
      return due;
    },
    get delay() {
      return delay;
    },
    /** Microphone: median capture-to-arrival time over the last second (window end → arrival). File: D. */
    get latencyMs() {
      if (mode === "file") return delay * 1000;
      const l = recent.map((r) => r.latency).filter(Number.isFinite).sort((a, b) => a - b);
      return l.length ? percentile(l, 0.5) * 1000 : 0;
    },
    get framesPerSecond() {
      return recent.length / LATE_WINDOW_S;
    },
    get framesReceived() {
      return framesReceived;
    },
    get clientSamples() {
      return clientSamples;
    },
    /** Time offset to continue the same timeline on a new connection (seconds into the source). */
    get position() {
      return timeOffset + clientSamples / sampleRate;
    },
    captureTime,
  };
}
