// The Wiki in the apps (specs/010-studio-library-wiki, FR-011): it says that the sound stays on the device.
import { expect, test, vi } from "vitest";
import { LISTENING } from "../../studio/wiki/shared.js";

vi.mock("../../studio/core/wording.js", () => import("../../app/wording.js"));

test("the part about listening names the device, and no server", () => {
  const text = LISTENING.flat().join(" ");
  expect(text).toMatch(/on this device\. Nothing is sent or stored\./);
  expect(text).not.toMatch(/server|this site|browser/);
});
