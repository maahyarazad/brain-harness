// A sound version of a visualization (specs/010-studio-library-wiki/contracts/sound-version.md): the original, whose
// settings a drive moves with the sound. Each of the seven is a small file, sound.js, next to its original. The originals
// do not know about it.
import { createAudioController } from "../../audio/audioController.js";
import { actionForKey, createSoundDrive, MAX_LEVEL, SOUND_ACTIONS, soundGateFor } from "../../audio/soundDrive.js";
import { defaultsOf } from "../../core/knobs.js";
import { PALETTE_OPTIONS, VIVID_PALETTE_OPTIONS } from "../../core/palettes.js";
import { STEP_S } from "./motion.js";

/** The most steps of the original for one of ours. */
const MAX_STEPS = 6;
const READOUT_EVERY = 30; // renders between readouts: about twice a second at 60 fps
const SILENCE = { bass: 0, mid: 0, treble: 0, beat: 0, ping: 0 };

/** The bright palettes too, as the fluid and the Kaleidoscope have them. */
const PALETTES = { options: [...VIVID_PALETTE_OPTIONS, ...PALETTE_OPTIONS] };
const sound = (key, label, min, extra) => ({ key, label, type: "range", min, max: MAX_LEVEL, step: 0.1, default: 1, group: "Sound", ...extra });

/**
 * @param {object} o
 * @param {string} o.id
 * @param {object} o.base the original's module
 * @param {Record<string, object>} o.keep its settings that stay the visitor's, each with what is different here
 * @param {object} [o.fixed] values of the original that differ from its defaults
 * @param {{ bass: string, mid: string, treble: string }} o.moves what each range of sound does, for the settings' names
 * @param {object[]} o.presets "Loud" comes after them
 * @param {object} o.thumbnail the recipe of the catalog picture
 * @param {number} [o.warmUp] steps of the original before the first picture, where it would begin with an empty one
 * @param {(o: { rng: () => number }) => { step(heard: object): object, reset(): void }} o.createDrive
 */
export function createSoundVersion({ id, base, keep, fixed = {}, moves, presets, thumbnail, warmUp = 0, createDrive }) {
  const kept = Object.keys(keep);
  const rest = { ...defaultsOf(base).values, ...fixed };

  return {
    id,
    name: base.name,
    animated: true,
    random: base.random,
    interactive: true, // M, S and D at least
    ...(base.multiTouch ? { multiTouch: true } : {}),
    stepsPerFrame: 1,
    actions: SOUND_ACTIONS,
    ...(base.defaultView ? { defaultView: base.defaultView, validateView: base.validateView } : {}),
    ...(base.quality ? { quality: base.quality } : {}),
    knobs: [
      ...kept.map((key) => {
        const knob = base.knobs.find((k) => k.key === key);
        return { ...knob, ...(knob.type === "palette" ? PALETTES : {}), ...keep[key] };
      }),
      sound("sensitivity", "Sensitivity", 1),
      sound("bass", `Low sounds: ${moves.bass}`, 0),
      sound("mid", `Middle sounds: ${moves.mid}`, 0),
      sound("treble", `Bright sounds: ${moves.treble}`, 0),
      { key: "demo", label: "Demonstration drive", type: "toggle", default: false, hidden: true }, // catalog picture and measurements
    ],
    presets: [...presets, { id: "loud", name: "Loud", values: { bass: MAX_LEVEL, mid: MAX_LEVEL, treble: MAX_LEVEL } }],
    thumbnail,

    create(canvas, config, ctx) {
      const ears = createSoundDrive();
      const drive = createDrive({ rng: ctx.rng });
      const pointer = { inside: false, held: false };
      let moved = {}; // the values the sound has moved
      let view = config.view ?? base.defaultView; // as far as we know: during a drag only the original knows
      let turned = null; // a view from the drive, not shown yet
      let time = 0;
      let owed = 0; // steps of the original, as a sum, so that 0.25 is every fourth
      let renders = 0;
      let destroyed = false;

      /** What the drive makes of it, taken over; the rest is for the caller. */
      function ask(heard) {
        const out = drive.step({ ...heard, time, pointer: { ...pointer }, view, values: config.values });
        if (out.values) moved = { ...moved, ...out.values };
        if (out.view) turned = view = out.view;
        return out;
      }
      const wanted = () => ({ ...rest, ...Object.fromEntries(kept.map((key) => [key, config.values[key]])), ...moved });

      ask({ ...SILENCE });
      let shown = { ...config, values: wanted(), input: null, view };
      turned = null;

      // The original may say what the visitor turned, but what they drew is for this picture only: the next one is the
      // sound's. `ctx` stays behind it, because the shell changes it (dpr).
      const childCtx = Object.assign(Object.create(ctx), {
        setView(v) {
          view = v;
          ctx.setView(v);
        },
        setInput(input) {
          shown = { ...shown, input }; // what it has already: a different one would start it again
        },
        setValues() {},
        openVisualization() {},
      });
      const inst = base.create(canvas, shown, childCtx);
      if (inst.unsupported) return inst;
      function begin() {
        if (!warmUp) return;
        for (let i = 0; i < warmUp; i++) inst.step();
        inst.render();
      }
      begin();

      const controller = ctx.audio ?? createAudioController({ ctx });
      const stopListening = controller.onSourceChange(() => ears.reset());
      // Random's shared controller has no such setting, and needs none: it shows the defaults.
      const setSoundGate = () => controller.setSoundGate?.(soundGateFor(config.values.sensitivity));
      setSoundGate();

      /** Shows the present values: update() draws too, so it takes the place of render(). */
      function show(keys, meta) {
        shown = { ...shown, values: wanted(), view: turned ?? undefined };
        turned = null;
        inst.update(shown, keys, meta);
      }

      return {
        path: inst.path,
        step() {
          time += STEP_S;
          const { frames } = controller.takeFrames(config.values, config.seed);
          const out = ask(ears.step(frames, config.values));
          if (out.inject?.length) inst.inject(out.inject);
          for (const ev of out.events ?? []) inst.pointer({ ...ev, x: ev.x * canvas.width, y: ev.y * canvas.height });
          owed += out.rate ?? 1;
          const steps = Math.floor(owed);
          owed -= steps;
          for (let i = 0; i < Math.min(steps, MAX_STEPS); i++) inst.step?.();
        },
        render() {
          const values = wanted();
          const keys = Object.keys(values).filter((key) => values[key] !== shown.values[key]);
          const free = inst.isFree ? inst.isFree() : !inst.isBusy?.();
          if ((keys.length || turned) && free) show(keys, { sweep: true });
          else inst.render?.();
          if (++renders % READOUT_EVERY === 0) controller.report({ levels: ears.levels });
          controller.endFrame();
        },
        update(c, changed = []) {
          config = c;
          setSoundGate();
          const keys = changed.filter((key) => kept.includes(key));
          if (keys.length) show(keys); // a paused picture shows the change too
        },
        /** The original and the drive from the start. The microphone is untouched. */
        reset() {
          time = owed = 0;
          moved = {};
          ears.reset();
          drive.reset();
          ask({ ...SILENCE });
          inst.reset?.();
          begin();
          controller.reset();
        },
        resize: (w, h) => inst.resize(w, h),
        isBusy: () => inst.isBusy?.() ?? false,
        action: (id) => controller.action(id),
        /** The visitor's Play and Pause (not the hidden-tab pause): listening follows them. */
        setPlaying: (playing) => controller.setPlaying(playing),
        pointer(ev) {
          if (ev.type === "key") {
            if (inst.pointer?.(ev)) return true;
            const action = actionForKey(ev);
            if (!action) return false;
            controller.action(action);
            return true;
          }
          pointer.inside = ev.type !== "leave";
          if (ev.type === "down") pointer.held = true;
          else if (ev.type === "up" || ev.type === "leave") pointer.held = false;
          return inst.pointer?.(ev);
        },
        destroy() {
          if (destroyed) return;
          destroyed = true;
          stopListening();
          controller.destroy();
          inst.destroy();
        },
        ...(import.meta.env.MODE !== "production" ? { __debug: { ...inst.__debug, controller, original: inst, shown: () => shown.values } } : {}),
      };
    },
  };
}
