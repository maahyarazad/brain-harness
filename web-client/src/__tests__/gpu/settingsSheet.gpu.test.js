// The sliding panel and the share buttons at real sizes (specs/007-kaleidoscope-random, FR-019 to FR-021). It needs no
// graphics card, but jsdom applies no layout, so it runs with the tests that use a real browser.
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import Viewer from "../../studio/components/Viewer.jsx";
import { makeStub } from "../studio/helpers/stubModule.js";
import "../../studio/studio.css";

let root = null;
let host = null;
const $ = (s) => host.querySelector(s);
const box = (s) => $(s).getBoundingClientRect();
const settle = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(ok, what) {
  for (let i = 0; i < 200; i++) {
    if (ok()) return;
    await settle(25);
  }
  throw new Error(`timed out: ${what}`);
}

async function mount(width, height) {
  await page.viewport(width, height);
  host = document.createElement("div");
  host.className = "studio";
  document.body.style.margin = "0";
  document.body.append(host);
  root = createRoot(host);
  const knobs = Array.from({ length: 12 }, (_, i) => ({ key: `k${i}`, label: `Setting ${i}`, type: "range", min: 1, max: 10, step: 1, default: 5 }));
  root.render(createElement(Viewer, { entry: makeStub({ module: { knobs } }).entry, active: true, motionPref: "off", onBack() {} }));
  await until(() => $(".settings-sheet") && $(".share"), "the viewer");
}

afterEach(() => {
  root?.unmount();
  host?.remove();
});

describe.each([[390, 844], [360, 640]])("on a phone, %i × %i", (w, h) => {
  test("the panel is hidden, then slides up under the picture and scrolls inside itself", async () => {
    await mount(w, h);
    expect(getComputedStyle($(".settings-sheet")).visibility).toBe("hidden");
    $(".sheet-btn").focus();
    await userEvent.keyboard("{Tab}");
    expect($(".settings-sheet").contains(document.activeElement)).toBe(false);

    $(".sheet-btn").click();
    await until(() => Math.abs(box(".settings-sheet").bottom - innerHeight) < 1, "the panel to be up");
    const s = box(".settings-sheet");
    expect(s.left).toBe(0);
    expect(s.width).toBe(document.documentElement.clientWidth);
    expect(s.height).toBeLessThanOrEqual(0.6 * h + 1);
    expect(s.height).toBeGreaterThan(200);
    const pic = box(".canvas-wrap");
    expect(pic.top).toBeGreaterThanOrEqual(-1);
    expect(pic.bottom).toBeLessThanOrEqual(s.top + 1);
    const body = $(".sheet-body");
    expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
    expect(document.activeElement).toBe($(".sheet-close"));
    expect(box(".sheet-close").height).toBeGreaterThanOrEqual(44);

    $(".sheet-close").click();
    await until(() => getComputedStyle($(".settings-sheet")).visibility === "hidden", "the panel to be gone");
  });

  test("the share buttons are at least 65.5 px high, and their labels fit, also while recording", async () => {
    await mount(w, h);
    const buttons = [...host.querySelectorAll(".share .tool-btn")];
    expect(buttons.length).toBeGreaterThanOrEqual(3);
    const check = () => {
      for (const b of buttons) {
        expect(b.getBoundingClientRect().height, b.textContent).toBeGreaterThanOrEqual(65.5);
        expect(b.scrollWidth, b.textContent).toBeLessThanOrEqual(b.clientWidth);
        expect(b.scrollHeight, b.textContent).toBeLessThanOrEqual(b.clientHeight);
      }
    };
    check();
    const record = buttons.find((b) => b.textContent.includes("Record"));
    if (record) {
      record.click();
      await until(() => record.textContent.includes("Stop recording"), "the recording");
      check();
    }
  });
});

test.each([721, 1280])("at %i px wide nothing has moved: no button, no bar, and the panels sit in the page", async (w) => {
  await mount(w, 800);
  expect(getComputedStyle($(".sheet-btn")).display).toBe("none");
  expect(getComputedStyle($(".sheet-head")).display).toBe("none");
  const side = box(".viewer-side");
  const [how, presets, settings] = [...host.querySelectorAll(".viewer-side .how, .viewer-side .panel:not(.how)")].map((e) => e.getBoundingClientRect());
  for (const r of [presets, settings]) {
    expect(r.left).toBeCloseTo(side.left, 0);
    expect(r.width).toBeCloseTo(side.width, 0);
  }
  expect(presets.top - how.bottom).toBeCloseTo(12, 0);
  expect(settings.top - presets.bottom).toBeCloseTo(12, 0);
});
