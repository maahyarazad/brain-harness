// @vitest-environment node
// The C# apps have their own copy of the resampler (audio/StreamingResampler.cs), tested against files recorded from this
// one. If this test fails, the two would hear different sound: change both, then run scripts/makeResamplerFixture.js.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { BLOCKS, FROM_RATES, TOLERANCE, resampleSignal, sha256 } from "../../../../scripts/makeResamplerFixture.js";

const recorded = path.resolve(process.cwd(), "../tests/Audio.Tests/Recorded");
const sidecar = JSON.parse(readFileSync(path.join(recorded, "resampler.json"), "utf8"));

describe("the resampler still gives what the C# port is tested against", () => {
  for (const fromRate of FROM_RATES) {
    const file = `resampler-${fromRate}.f32`;
    const bytes = readFileSync(path.join(recorded, file));

    test(`${file} is the recording its sidecar describes`, () => {
      expect(sha256(bytes)).toBe(sidecar.recordings[file].sha256);
      expect(bytes.length).toBe(sidecar.recordings[file].samples * 4);
    });

    test.each(BLOCKS)(`${fromRate} Hz in blocks of %i`, (block) => {
      const out = resampleSignal(fromRate, block);
      expect(out.length).toBe(bytes.length / 4);
      let worst = 0;
      for (let i = 0; i < out.length; i++) worst = Math.max(worst, Math.abs(out[i] - bytes.readFloatLE(i * 4)));
      expect(worst).toBeLessThanOrEqual(TOLERANCE);
    });
  }
});
