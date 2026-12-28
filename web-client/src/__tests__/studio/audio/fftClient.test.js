// specs/006-sync-audio-visual/contracts/audio-client.md § fftClient.js (task T011; restored 2026-12-13, task T160:
// the studio streams to /fft again)
import { afterEach, describe, expect, test, vi } from "vitest";
import { connectFft, fftUrl, MAX_CLIENT_BUFFERED } from "../../../studio/audio/fftClient.js";
import { createFakeWebSocketClass } from "../../helpers/audioStubs.js";

const CONFIG = { type: "config", sampleRate: 44100, fftSize: 1024, hopSize: 512, bins: 513, frameBytes: 2052, format: "pcm", window: "hann", magnitude: "raw" };

function setup() {
  const WS = createFakeWebSocketClass();
  const client = connectFft({ url: "ws://test/fft?format=pcm", WebSocketImpl: WS });
  const ws = WS.instances[0];
  return { client, ws };
}

afterEach(() => vi.useRealTimers());

describe("connectFft", () => {
  test("ready resolves with the config message; binary is arraybuffer", async () => {
    const { client, ws } = setup();
    expect(ws.binaryType).toBe("arraybuffer");
    ws.open();
    ws.deliverText(CONFIG);
    await expect(client.ready).resolves.toEqual(CONFIG);
    expect(client.config).toEqual(CONFIG);
  });

  test("2052-byte binary frames reach onSpectrum as Float32Array(513)", async () => {
    const { client, ws } = setup();
    const got = [];
    client.onSpectrum = (s) => got.push(s);
    ws.open();
    ws.deliverText(CONFIG);
    const f = new Float32Array(513);
    f[23] = 255.75;
    ws.deliverBinary(f);
    expect(got).toHaveLength(1);
    expect(got[0]).toBeInstanceOf(Float32Array);
    expect(got[0]).toHaveLength(513);
    expect(got[0][23]).toBeCloseTo(255.75, 5);
  });

  test("a wrong-length binary message closes with a protocol error", async () => {
    const { client, ws } = setup();
    const closed = vi.fn();
    client.onClose = closed;
    ws.open();
    ws.deliverText(CONFIG);
    ws.deliverBinary(new Float32Array(100));
    expect(closed).toHaveBeenCalledTimes(1);
    expect(closed.mock.calls[0][0].code).toBe("protocol");
  });

  test("drop notices reach onDrop", () => {
    const { client, ws } = setup();
    const drops = [];
    client.onDrop = (d) => drops.push(d);
    ws.open();
    ws.deliverText(CONFIG);
    ws.deliverText({ type: "drop", where: "input", bytes: 2048 });
    ws.deliverText({ type: "drop", where: "output", frames: 3 });
    expect(drops).toEqual([{ type: "drop", where: "input", bytes: 2048 }, { type: "drop", where: "output", frames: 3 }]);
  });

  const closeCases = [
    ["a failed connection before config", (ws) => ws.failToConnect(), "unreachable"],
    ["1013 before config", (ws) => { ws.open(); ws.serverClose(1013, "too many connections"); }, "busy"],
    ["1008 origin before config", (ws) => { ws.open(); ws.serverClose(1008, "origin not allowed"); }, "refused"],
  ];
  test.each(closeCases)("%s → %s", async (_, act, code) => {
    const { client, ws } = setup();
    const closed = vi.fn();
    client.onClose = closed;
    act(ws);
    await expect(client.ready).rejects.toMatchObject({ code });
    expect(closed.mock.calls[0][0].code).toBe(code);
  });

  const afterConfig = [
    ["1011 analysis stopped", 1011, "analysis stopped", "lost"],
    ["an unexpected 1006", 1006, "", "lost"],
    ["1000 idle", 1000, "idle", "idle"],
    ["1013", 1013, "", "busy"],
    ["1008", 1008, "origin not allowed", "refused"],
  ];
  test.each(afterConfig)("after config, %s → %s", (_, codeNum, reason, code) => {
    const { client, ws } = setup();
    const closed = vi.fn();
    client.onClose = closed;
    ws.handshake();
    ws.serverClose(codeNum, reason);
    expect(closed.mock.calls[0][0].code).toBe(code);
  });

  test("no config within 5 s → unreachable", async () => {
    vi.useFakeTimers();
    const WS = createFakeWebSocketClass();
    const client = connectFft({ url: "ws://x", WebSocketImpl: WS });
    WS.instances[0].open();
    vi.advanceTimersByTime(5001);
    await expect(client.ready).rejects.toMatchObject({ code: "unreachable" });
  });

  test("close() by us reports null, once", () => {
    const { client, ws } = setup();
    const closed = vi.fn();
    client.onClose = closed;
    ws.handshake();
    client.close();
    client.close();
    expect(closed).toHaveBeenCalledTimes(1);
    expect(closed.mock.calls[0][0]).toBeNull();
    expect(ws.closedWith.code).toBe(1000);
  });

  test("send() sends the samples' bytes, and drops (returns false) when too much is buffered", () => {
    const { client, ws } = setup();
    expect(client.send(new Float32Array(512))).toBe(false); // not open yet
    ws.handshake();
    expect(client.send(new Float32Array(512))).toBe(true);
    expect(ws.sent[0].byteLength).toBe(2048);
    const view = new Float32Array(1024).subarray(512);
    expect(client.send(view)).toBe(true);
    expect(ws.sent[1].byteLength).toBe(2048);
    ws.bufferedAmount = MAX_CLIENT_BUFFERED + 1;
    expect(client.send(new Float32Array(512))).toBe(false);
    expect(ws.sent).toHaveLength(2);
  });
});

describe("fftUrl", () => {
  test("ws: on http pages, wss: on https pages, on the page's host", () => {
    expect(fftUrl("pcm", { base: "", location: { href: "http://localhost:5173/studio/audio-fluid" } })).toBe("ws://localhost:5173/fft?format=pcm");
    expect(fftUrl("pcm", { base: "", location: { href: "https://visualization-playground.space/studio" } })).toBe("wss://visualization-playground.space/fft?format=pcm");
  });

  test("uses the host of VITE_API_BASE_URL when it is set", () => {
    expect(fftUrl("pcm", { base: "https://api.example.com/", location: { href: "http://localhost:5173/" } })).toBe("wss://api.example.com/fft?format=pcm");
  });
});
