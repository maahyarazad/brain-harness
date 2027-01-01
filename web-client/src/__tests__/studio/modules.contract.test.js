import { vi } from "vitest";
import { CATALOG } from "../../studio/catalog.js";
import { defaultsOf, validateConfig, applyPreset } from "../../studio/core/knobs.js";
import { installCanvasStub } from "./canvasStub.js";
import { runModule } from "./harness.js";

installCanvasStub();

const KNOB_TYPES = ["range", "choice", "toggle", "text", "palette"];

// The runtime tests run every kernel on the main thread (jsdom has no workers),
// so at full defaults the heaviest modules come close to the 5s test timeout on
// slow CI runners. These lighter values still go through the same code paths.
const LIGHT_VALUES = {
  "audio-random": { demo: true }, // the catalog picture: otherwise every visit is a new order
  dla: { particles: 1000 },
  "collatz-coral": { count: 1000 },
};

function testConfig(module, extra = {}) {
  const cfg = defaultsOf(module);
  return { ...cfg, values: { ...cfg.values, ...LIGHT_VALUES[module.id] }, ...extra };
}

describe.each(CATALOG.map((e) => [e.id, e]))("%s", (id, entry) => {
  let module;
  beforeAll(async () => {
    module = (await entry.load()).default;
  });

  test("has the required fields", () => {
    expect(module.id).toBe(id);
    expect(typeof module.name).toBe("string");
    expect(module.howItWorks).toBeUndefined(); // explanations are in the Wiki (studio/wiki/)
    for (const k of ["animated", "random", "interactive"]) expect(typeof module[k]).toBe("boolean");
    expect(typeof module.create).toBe("function");
    expect(Array.isArray(module.presets)).toBe(true);
  });

  test("knob definitions are valid", () => {
    const keys = new Set();
    for (const k of module.knobs) {
      expect(KNOB_TYPES).toContain(k.type);
      expect(keys.has(k.key)).toBe(false);
      keys.add(k.key);
      expect(typeof k.label).toBe("string");
      if (k.type === "range") {
        expect(k.min).toBeLessThan(k.max);
        expect(k.step).toBeGreaterThan(0);
      }
      if (k.type === "choice") expect(k.options.length).toBeGreaterThanOrEqual(2);
    }
  });

  test("defaults and presets validate without replacements", () => {
    expect(validateConfig(module, defaultsOf(module)).replaced).toEqual([]);
    for (const p of module.presets) {
      const a = applyPreset(module, p.id);
      expect(validateConfig(module, { values: a.values, input: a.input, seed: 1 }).replaced).toEqual([]);
    }
  });

  test("the catalog-picture recipe is valid", () => {
    const r = module.thumbnail;
    if (!r) return;
    if (r.presetId) expect(module.presets.map((p) => p.id)).toContain(r.presetId);
    const base = r.presetId ? applyPreset(module, r.presetId).values : defaultsOf(module).values;
    expect(validateConfig(module, { values: { ...base, ...r.values }, seed: 1 }).replaced).toEqual([]);
    if (r.view) expect(module.validateView(r.view)).toMatchObject({ value: r.view, replaced: [] });
    if (r.quality !== undefined) {
      expect(r.quality).toBeGreaterThan(0.3);
      expect(r.quality).toBeLessThanOrEqual(1);
    }
    if (r.steps !== undefined) {
      expect(module.animated).toBe(true);
      // "done" steps until isDone(), which run-kind sweep modules implement.
      if (r.steps === "done") expect(module.sweep?.kind).toBe("run");
      else {
        expect(Number.isInteger(r.steps)).toBe(true);
        expect(r.steps).toBeGreaterThanOrEqual(0);
        expect(r.steps).toBeLessThanOrEqual(20000);
      }
    }
  });

  test("runs create → update → step → resize → destroy without Math.random", async () => {
    const spy = vi.spyOn(Math, "random");
    const cfg = testConfig(module);
    const { inst, handle, canvas } = await runModule(module, cfg, { steps: module.animated ? 10 : 0 });
    inst.update(cfg, []);
    await handle.ctx.idle();
    canvas.width = 200;
    canvas.height = 150;
    inst.resize(200, 150);
    await handle.ctx.idle();
    if (module.animated) inst.reset();
    inst.destroy();
    handle.dispose();
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  test("same configuration gives the same picture", async () => {
    const cfg = testConfig(module, { seed: 12345 });
    const steps = module.animated ? 15 : 0;
    const a = await runModule(module, cfg, { steps });
    a.inst.destroy();
    a.handle.dispose();
    const b = await runModule(module, cfg, { steps });
    b.inst.destroy();
    b.handle.dispose();
    expect(b.calls.length).toBeGreaterThan(0);
    expect(b.calls).toEqual(a.calls);
  });
  // ---- additions from specs/005-navier-stokes-fluid-performance/contracts/module-additions.md ----

  test("optional shell-contract fields are valid", () => {
    if (module.multiTouch !== undefined) {
      expect(typeof module.multiTouch).toBe("boolean");
      if (module.multiTouch) expect(module.interactive).toBe(true);
    }
    if (module.actions !== undefined) {
      expect(Array.isArray(module.actions)).toBe(true);
      expect(module.actions.length).toBeGreaterThanOrEqual(1);
      expect(module.actions.length).toBeLessThanOrEqual(4);
      expect(module.animated || module.interactive).toBe(true);
      const ids = new Set();
      for (const a of module.actions) {
        expect(typeof a.id).toBe("string");
        expect(ids.has(a.id)).toBe(false);
        ids.add(a.id);
        expect(typeof a.label).toBe("string");
        expect(a.label.length).toBeGreaterThan(0);
        expect(typeof a.title).toBe("string");
        if (a.key !== undefined) {
          expect(a.key).toHaveLength(1);
          // Space, "." and R belong to the shell (play/pause, step, restart).
          expect([" ", ".", "r", "R"]).not.toContain(a.key);
        }
      }
    }
  });

  test("a quality descriptor is valid and gives the module its Quality knob", () => {
    const knob = module.knobs.find((k) => k.key === "quality");
    if (!module.quality) {
      expect(knob).toBeUndefined();
      return;
    }
    expect(knob).toBeDefined();
    expect(knob.type).toBe("choice");
    expect(knob.group).toBe("Performance");
    expect(knob.default).toBe(module.animated ? "auto" : "medium");
    expect(knob.options.map((o) => o.value)).toEqual(module.animated ? ["auto", "low", "medium", "high"] : ["low", "medium", "high"]);
    const { scale, levers } = module.quality;
    expect(scale || levers).toBeTruthy();
    if (scale) {
      for (const [level, f] of Object.entries(scale)) {
        expect(["low", "medium", "high"]).toContain(level);
        expect(f).toBeGreaterThan(0);
        expect(f).toBeLessThanOrEqual(1);
      }
      // Medium is today's behaviour (FR-021).
      if (scale.medium !== undefined) expect(scale.medium).toBe(1);
    }
    if (levers) {
      for (const level of ["low", "medium", "high"]) expect(typeof levers[level]).toBe("object");
    }
  });

  test("an instance has the methods its module's optional fields promise", async () => {
    const { inst, handle } = await runModule(module, testConfig(module), { steps: 0 });
    if (module.actions) expect(typeof inst.action).toBe("function");
    // Auto changes an animated module's level without update(), so it must offer setQuality. A static module
    // reads its levers when update(config, ["quality"]) redraws it.
    if (module.quality?.levers && module.animated) expect(typeof inst.setQuality).toBe("function");
    if (inst.unsupported) {
      // A module that could not start still answers every call the shell makes.
      for (const name of ["update", "resize", "destroy"]) expect(typeof inst[name]).toBe("function");
      if (module.animated) for (const name of ["step", "render", "reset"]) expect(typeof inst[name]).toBe("function");
    }
    inst.destroy();
    handle.dispose();
  });
});
