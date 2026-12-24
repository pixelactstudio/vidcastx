import { describe, expect, it } from "vitest";

import type { HealthSample } from "#app/features/live-streams/utils/health";
import { healthReadings, healthWarnings, measuredAgo } from "#app/features/live-streams/utils/health";

function sample(overrides: Partial<HealthSample> = {}): HealthSample {
  return {
    measuredAt: "2026-12-09T10:00:00.000Z",
    sampleSeconds: 6,
    width: 1920,
    height: 1080,
    frameRate: 30,
    videoBitrateKbps: 5980,
    keyframeIntervalSeconds: 2,
    ...overrides,
  };
}

describe("healthReadings", () => {
  it("shows bitrate, frame rate, resolution and keyframe interval", () => {
    expect(healthReadings(sample()).map((reading) => [reading.label, reading.value])).toEqual([
      ["Bitrate", "5,980 kbps"],
      ["Frame rate", "30 fps"],
      ["Resolution", "1920×1080"],
      ["Keyframe interval", "2.00 s"],
    ]);
  });

  it("shows fractional frame rates and what could not be measured", () => {
    const readings = healthReadings(
      sample({ frameRate: 29.97, width: null, videoBitrateKbps: null, keyframeIntervalSeconds: null }),
    );
    expect(readings.map((reading) => reading.value)).toEqual(["—", "29.97 fps", "—", "Over 3 s"]);
  });
});

describe("healthWarnings", () => {
  it("has nothing to say about a stream set up as the guide says", () => {
    expect(healthWarnings(sample())).toEqual([]);
    expect(healthWarnings(sample({ keyframeIntervalSeconds: 2.2 }))).toEqual([]);
  });

  it("asks for a 2 s keyframe interval when it is longer, shorter or unknown", () => {
    expect([4, 1, null].map((interval) => healthWarnings(sample({ keyframeIntervalSeconds: interval }))[0])).toEqual([
      expect.objectContaining({ id: "keyframes", title: "Keyframes are too far apart" }),
      expect.objectContaining({ id: "keyframes", title: "Keyframes are too close together" }),
      expect.objectContaining({ id: "keyframes", title: "Keyframes are too far apart" }),
    ]);
  });

  it("warns about a very low bitrate", () => {
    expect(healthWarnings(sample({ videoBitrateKbps: 300 }))).toEqual([
      expect.objectContaining({ id: "bitrate", title: "The bitrate is very low" }),
    ]);
  });
});

describe("measuredAgo", () => {
  const now = new Date("2026-12-09T10:00:00.000Z");

  it("counts seconds, then minutes", () => {
    expect(measuredAgo("2026-12-09T09:59:56.000Z", now)).toBe("Measured 4 s ago");
    expect(measuredAgo(new Date("2026-12-09T09:57:00.000Z"), now)).toBe("Measured 3 min ago");
  });

  it("never says a sample is from the future", () => {
    expect(measuredAgo("2026-12-09T10:00:02.000Z", now)).toBe("Measured 0 s ago");
  });
});
