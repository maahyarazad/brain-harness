import { vi } from "vitest";
import { createModuleContext } from "../../../studio/core/moduleContext.js";

describe("module context: message, restart and GPU switch (specs/005 contracts/module-additions.md)", () => {
  test("showMessage hands the message to the shell, clearMessage clears it", () => {
    const onMessage = vi.fn();
    const { ctx } = createModuleContext({ onMessage });
    const onAction = vi.fn();
    ctx.showMessage({ text: "Needs graphics acceleration.", actionLabel: "Restart", onAction });
    expect(onMessage).toHaveBeenLastCalledWith({ text: "Needs graphics acceleration.", actionLabel: "Restart", onAction });
    ctx.clearMessage();
    expect(onMessage).toHaveBeenLastCalledWith(null);
  });

  test("a message without an action is fine", () => {
    const onMessage = vi.fn();
    const { ctx } = createModuleContext({ onMessage });
    ctx.showMessage({ text: "Hello" });
    expect(onMessage).toHaveBeenCalledWith({ text: "Hello" });
  });

  test("a message with no text is ignored (nothing to show)", () => {
    const onMessage = vi.fn();
    const { ctx } = createModuleContext({ onMessage });
    ctx.showMessage({});
    ctx.showMessage(null);
    ctx.showMessage({ text: 5 });
    expect(onMessage).not.toHaveBeenCalled();
  });

  test("requestRestart passes the options on, with an empty object by default", () => {
    const onRestart = vi.fn();
    const { ctx } = createModuleContext({ onRestart });
    ctx.requestRestart();
    expect(onRestart).toHaveBeenLastCalledWith({});
    ctx.requestRestart({ forceProcessor: true });
    expect(onRestart).toHaveBeenLastCalledWith({ forceProcessor: true });
  });

  test("gpuForced defaults to 'auto' and can be set to 'off'", () => {
    expect(createModuleContext().ctx.gpuForced).toBe("auto");
    expect(createModuleContext({ gpuForced: "off" }).ctx.gpuForced).toBe("off");
    expect(createModuleContext({ gpuForced: "nonsense" }).ctx.gpuForced).toBe("auto");
  });

  test("all three are no-ops by default, so a module can call them in any test", () => {
    const { ctx } = createModuleContext();
    expect(() => {
      ctx.showMessage({ text: "x" });
      ctx.clearMessage();
      ctx.requestRestart({});
    }).not.toThrow();
  });

  test("after dispose the shell hears nothing more (a destroyed module cannot restart the viewer)", () => {
    const onMessage = vi.fn();
    const onRestart = vi.fn();
    const handle = createModuleContext({ onMessage, onRestart });
    handle.dispose();
    handle.ctx.showMessage({ text: "late" });
    handle.ctx.clearMessage();
    handle.ctx.requestRestart({ forceProcessor: true });
    expect(onMessage).not.toHaveBeenCalled();
    expect(onRestart).not.toHaveBeenCalled();
  });

  test("the existing members still work", async () => {
    const onNotice = vi.fn();
    const onStats = vi.fn();
    const { ctx } = createModuleContext({ seed: 7, dpr: 2, onNotice, onStats });
    ctx.reportNotice("n");
    ctx.reportStats({ a: 1 });
    expect(onNotice).toHaveBeenCalledWith("n");
    expect(onStats).toHaveBeenCalledWith({ a: 1 });
    expect(ctx.dpr).toBe(2);
    expect(typeof ctx.rng()).toBe("number");
    await ctx.idle();
  });
});

describe("module context: requestPlay (specs/006-sync-audio-visual contracts/audio-fluid-module.md §7)", () => {
  test("requestPlay asks the shell to play", () => {
    const onPlayRequest = vi.fn();
    const { ctx } = createModuleContext({ onPlayRequest });
    ctx.requestPlay();
    expect(onPlayRequest).toHaveBeenCalledTimes(1);
  });

  test("it is a no-op by default and after dispose", () => {
    expect(() => createModuleContext().ctx.requestPlay()).not.toThrow();
    const onPlayRequest = vi.fn();
    const handle = createModuleContext({ onPlayRequest });
    handle.dispose();
    handle.ctx.requestPlay();
    expect(onPlayRequest).not.toHaveBeenCalled();
  });
});

describe("module context: reportDetails (specs/006-sync-audio-visual)", () => {
  test("hands the shell a flat { title, ...stats }, and passes null on (the panel then shows dashes)", () => {
    const onDetails = vi.fn();
    const { ctx } = createModuleContext({ onDetails });
    ctx.reportDetails({ title: "WebSocket /fft (PCM)", stats: { requestsSent: 3, responsesReceived: 2 } });
    expect(onDetails).toHaveBeenLastCalledWith({ title: "WebSocket /fft (PCM)", requestsSent: 3, responsesReceived: 2 }, "status");
    ctx.reportDetails(null);
    expect(onDetails).toHaveBeenLastCalledWith(null, "status");
    ctx.reportDetails({ slot: "controls", title: "Microphone", stats: { latencyMs: 12 } });
    expect(onDetails).toHaveBeenLastCalledWith({ title: "Microphone", latencyMs: 12 }, "controls");
    ctx.reportDetails(null, "controls");
    expect(onDetails).toHaveBeenLastCalledWith(null, "controls");
  });

  test("is a no-op by default and after dispose", () => {
    expect(() => createModuleContext().ctx.reportDetails({ title: "x", stats: {} })).not.toThrow();
    const onDetails = vi.fn();
    const handle = createModuleContext({ onDetails });
    handle.dispose();
    handle.ctx.reportDetails({ title: "x", stats: {} });
    expect(onDetails).not.toHaveBeenCalled();
  });
});
