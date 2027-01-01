// Random's visualizations, loaded one by one (specs/010-studio-library-wiki/contracts/studio-stage.md §5).

import { defaultsOf } from "../../core/knobs.js";

/** @param {{ id: string, load: () => Promise<{ default: object }>, needsSound?: boolean, notFirst?: boolean }[]} items */
export function createLoader(items) {
  const modules = new Map(); // id → module
  let first = null; // the item that prepare() chose

  /** Loads one, and lets it prepare itself (the kaleidoscope compiles its shader in the background). */
  async function load(item) {
    const module = (await item.load()).default;
    await module.prepare?.(defaultsOf(module));
    modules.set(item.id, module);
    return module;
  }

  return {
    items,
    load,
    /** Its module, or null as long as it is not loaded. */
    get: (item) => modules.get(item.id) ?? null,
    get first() {
      return first;
    },
    /**
     * Before the instance is made: loads `ids`, or else one at random to begin with. Without a microphone that listens it
     * is none that needs sound, and never one with `notFirst`. If one cannot be loaded, another is tried.
     */
    async prepare({ ids = null, listening = false, rng }) {
      if (ids) {
        await Promise.all(items.filter((i) => ids.includes(i.id)).map(load));
        return;
      }
      const choices = items.filter((i) => !i.notFirst && (listening || !i.needsSound));
      for (;;) {
        const [item] = choices.splice(Math.min(choices.length - 1, Math.floor(rng() * choices.length)), 1);
        try {
          await load(item);
          first = item;
          return;
        } catch (err) {
          if (!choices.length) throw err;
        }
      }
    },
  };
}
