// The pictures at the side of the Studio's canvas (specs/010-studio-library-wiki/contracts/studio-stage.md §3).
import { useRef } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import PictureStrip, { CLOSE_AFTER_MS, OPEN_AFTER_MS, useStripMode } from "../../studio/components/PictureStrip.jsx";
import { STUDIO } from "../../studio/catalog.js";

const WIDTH = 1000;
let mouse; // whether there is one
let width;
let observers;
let queries;
beforeEach(() => {
  vi.useFakeTimers();
  mouse = true;
  width = WIDTH;
  observers = [];
  queries = [];
  window.matchMedia = (media) => {
    const query = { media, get matches() { return media.includes("hover: hover") && mouse; }, addEventListener: (_, fn) => queries.push(fn), removeEventListener() {} };
    return query;
  };
  vi.stubGlobal("ResizeObserver", class {
    constructor(fn) {
      observers.push(fn);
    }
    observe() {}
    disconnect() {}
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => width);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() => ({ left: 0, top: 0, right: width, bottom: 700, width, height: 700 }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function Area({ onPick, disabled, currentId = "audio-random" }) {
  const areaRef = useRef(null);
  const mode = useStripMode(areaRef);
  const strip = <PictureStrip entries={STUDIO} currentId={currentId} mode={mode} onPick={onPick} areaRef={areaRef} disabled={disabled} />;
  return (
    <>
      <div ref={areaRef} data-testid="area">
        <canvas tabIndex={0} />
        <button type="button">Full screen</button>
        {mode === "strip" && strip}
      </div>
      {mode === "row" && strip}
      <button type="button">After</button>
    </>
  );
}

function mount(props = {}) {
  const onPick = vi.fn();
  const view = render(<Area onPick={onPick} {...props} />);
  const canvas = view.container.querySelector("canvas");
  const pass = (ms) => act(() => vi.advanceTimersByTime(ms));
  const move = (x, { target = canvas, buttons = 0, pointerType = "mouse" } = {}) => fireEvent.pointerMove(target, { clientX: x, clientY: 300, buttons, pointerType });
  const nav = () => screen.getByRole("navigation", { name: "Visualizations" });
  const isOpen = () => !nav().classList.contains("strip-closed");
  const open = () => {
    move(WIDTH - 50);
    pass(OPEN_AFTER_MS);
    expect(isOpen()).toBe(true);
    move(WIDTH - 60, { target: nav() });
  };
  const link = (name) => within(nav()).getByRole("link", { name });
  return { ...view, onPick, canvas, pass, move, nav, isOpen, open, link, handle: () => screen.queryByRole("button", { name: "Show the visualizations" }), update: (p) => view.rerender(<Area onPick={onPick} {...props} {...p} />) };
}

describe("what it shows", () => {
  test("a link with picture and name to each of the eleven, the present one marked", () => {
    const s = mount({ currentId: "audio-boids" });
    const links = within(s.nav()).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(STUDIO.map((e) => `/studio/${e.id}`));
    expect(links).toHaveLength(11);
    expect(links.map((a) => a.textContent)).toEqual(STUDIO.map((e) => e.name));
    expect(links[1].querySelector("img")).toHaveAttribute("src", "/thumbs/audio-fluid.webp");
    expect(links.filter((a) => a.getAttribute("aria-current") === "true")).toEqual([s.link("Boids")]);
  });

  test("a click picks; with Ctrl, Shift or the middle button it is the browser's", () => {
    const s = mount();
    s.open();
    for (const init of [{ ctrlKey: true }, { shiftKey: true }, { button: 1 }]) fireEvent.click(s.link("Boids"), init);
    expect(s.onPick).not.toHaveBeenCalled();
    fireEvent.click(s.link("Boids"));
    expect(s.onPick.mock.calls.map(([e]) => e.id)).toEqual(["audio-boids"]);
  });
});

describe("the mouse", () => {
  test("it opens when the mouse has rested 150 ms in the right 200 px, and closes 400 ms after it left", () => {
    const s = mount();
    expect(s.isOpen()).toBe(false);
    s.move(WIDTH - 201);
    s.pass(1000);
    expect(s.isOpen()).toBe(false);
    s.move(WIDTH - 199);
    s.pass(OPEN_AFTER_MS - 1);
    expect(s.isOpen()).toBe(false);
    s.move(WIDTH - 150); // it may move while it waits
    s.pass(1);
    expect(s.isOpen()).toBe(true);
    s.move(WIDTH - 20, { target: s.nav() });
    s.pass(5000);
    expect(s.isOpen()).toBe(true);
    s.move(WIDTH - 300);
    s.pass(CLOSE_AFTER_MS - 1);
    expect(s.isOpen()).toBe(true);
    s.pass(1);
    expect(s.isOpen()).toBe(false);
  });

  test("it also closes when the mouse, resting there while it opened, leaves in one jump", () => {
    for (const leave of [(s) => s.move(200), (s) => fireEvent.pointerLeave(screen.getByTestId("area"), { pointerType: "mouse" })]) {
      const s = mount();
      s.move(WIDTH - 50);
      s.pass(OPEN_AFTER_MS);
      expect(s.isOpen()).toBe(true);
      leave(s);
      s.pass(CLOSE_AFTER_MS);
      expect(s.isOpen()).toBe(false);
      s.unmount();
    }
  });

  test("back within 400 ms it stays open", () => {
    const s = mount();
    s.open();
    s.move(WIDTH - 300);
    s.pass(CLOSE_AFTER_MS - 50);
    s.move(WIDTH - 100);
    s.pass(1000);
    expect(s.isOpen()).toBe(true);
  });

  test("leaving the picture closes it too", () => {
    const s = mount();
    s.open();
    fireEvent.pointerLeave(s.getByTestId("area"), { pointerType: "mouse" });
    s.pass(CLOSE_AFTER_MS);
    expect(s.isOpen()).toBe(false);
  });

  test("crossing the right side quickly does not open it", () => {
    const s = mount();
    s.move(WIDTH - 100);
    s.pass(OPEN_AFTER_MS - 10);
    s.move(WIDTH - 400);
    s.pass(1000);
    s.move(WIDTH - 100);
    s.pass(OPEN_AFTER_MS - 10);
    fireEvent.pointerLeave(s.getByTestId("area"), { pointerType: "mouse" });
    s.pass(1000);
    expect(s.isOpen()).toBe(false);
  });

  test("not with a button held down, by a finger, or over the canvas's own buttons", () => {
    const s = mount();
    s.move(WIDTH - 100, { buttons: 1 });
    s.pass(1000);
    s.move(WIDTH - 100, { pointerType: "touch" });
    s.pass(1000);
    s.move(WIDTH - 20, { target: screen.getByRole("button", { name: "Full screen" }) });
    s.pass(1000);
    expect(s.isOpen()).toBe(false);
  });

  test("pressing the button while it waits stops it", () => {
    const s = mount();
    s.move(WIDTH - 100);
    fireEvent.pointerDown(s.canvas, { pointerType: "mouse" });
    s.pass(1000);
    expect(s.isOpen()).toBe(false);
  });

  test("a pick with the mouse leaves it open until the mouse goes; then the keyboard is the picture's again", () => {
    const s = mount();
    s.open();
    s.link("Boids").focus();
    fireEvent.click(s.link("Boids"));
    s.pass(1000);
    expect(s.isOpen()).toBe(true);
    s.move(100);
    s.pass(CLOSE_AFTER_MS);
    expect(s.isOpen()).toBe(false);
    expect(document.activeElement).toBe(s.canvas);
  });
});

describe("the keyboard", () => {
  test("focus opens it, Escape closes it and goes to the picture", () => {
    const s = mount();
    act(() => s.link("Random").focus());
    expect(s.isOpen()).toBe(true);
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
    expect(s.isOpen()).toBe(false);
    expect(document.activeElement).toBe(s.canvas);
  });

  test("a mouse that only lies there does not close what the keyboard opened; going on does", () => {
    const s = mount();
    act(() => s.link("Random").focus());
    s.move(100);
    s.pass(5000);
    expect(s.isOpen()).toBe(true);
    act(() => screen.getByRole("button", { name: "After" }).focus());
    expect(s.isOpen()).toBe(false);
  });

  test("a pick closes it, and the keyboard goes to the picture", () => {
    const s = mount();
    act(() => s.link("Boids").focus());
    fireEvent.click(s.link("Boids"));
    expect(s.onPick).toHaveBeenCalledTimes(1);
    expect(s.isOpen()).toBe(false);
    expect(document.activeElement).toBe(s.canvas);
  });
});

test("the handle opens it and is gone while it is open; a click on the picture closes it", () => {
  const s = mount();
  expect(s.handle()).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(s.handle());
  expect(s.isOpen()).toBe(true);
  expect(s.handle()).toBeNull();
  expect(document.activeElement).toBe(s.link("Random"));
  fireEvent.pointerDown(s.canvas, { pointerType: "touch" });
  expect(s.isOpen()).toBe(false);
  expect(s.handle()).not.toBeNull();
});

test("while recording it stays closed and picks nothing", () => {
  const s = mount();
  s.open();
  s.update({ disabled: true });
  expect(s.isOpen()).toBe(false);
  expect(s.handle()).toBeNull();
  s.move(WIDTH - 100);
  s.pass(1000);
  act(() => s.link("Boids").focus());
  expect(s.isOpen()).toBe(false);
  fireEvent.click(s.link("Boids"));
  expect(s.onPick).not.toHaveBeenCalled();
});

describe("without a mouse, or on a small picture, it is a row under the picture", () => {
  test.each([["no mouse", () => (mouse = false)], ["599 px", () => (width = 599)]])("%s", (_, set) => {
    set();
    const s = mount({ currentId: "audio-boids" });
    expect(s.nav()).toHaveClass("strip-row");
    expect(s.getByTestId("area").contains(s.nav())).toBe(false);
    expect(s.handle()).toBeNull();
    fireEvent.click(s.link("Julia set"));
    expect(s.onPick.mock.calls[0][0].id).toBe("audio-julia");
  });

  test("the present one is scrolled into view, and nothing else scrolls", () => {
    mouse = false;
    width = 400;
    const page = vi.fn();
    Element.prototype.scrollIntoView = page;
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(112);
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function left() {
      return [...(this.parentElement?.children ?? [])].indexOf(this) * 120;
    });
    const s = mount({ currentId: "audio-boids" });
    const at = STUDIO.findIndex((e) => e.id === "audio-boids");
    expect(s.nav().querySelector("ul").scrollLeft).toBe(at * 120 - (400 - 112) / 2);
    expect(page).not.toHaveBeenCalled();
    delete Element.prototype.scrollIntoView;
  });

  test("turning a phone or plugging in a mouse changes it", () => {
    width = 400;
    const s = mount();
    expect(s.nav()).toHaveClass("strip-row");
    width = 800;
    act(() => observers.forEach((fn) => fn()));
    expect(s.nav()).toHaveClass("strip-strip");
    mouse = false;
    act(() => queries.forEach((fn) => fn()));
    expect(s.nav()).toHaveClass("strip-row");
  });
});
