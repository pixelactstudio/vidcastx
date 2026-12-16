import { describe, expect, it } from "vitest";

import type { HealthSample } from "#app/features/live-streams/utils/health";
import { healthRows, healthWarnings, measuredAgo } from "#app/features/live-streams/utils/health";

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

describe("healthRows", () => {
  it("shows bitrate, frame rate, resolution and keyframe interval", () => {
    expect(healthRows(sample())).toEqual([
      { label: "Bitrate", value: "5,980 kbps (video)" },
      { label: "Frame rate", value: "30 fps" },
      { label: "Resolution", value: "1920×1080" },
      { label: "Keyframe interval", value: "2.00 s" },
    ]);
  });

  it("shows fractional frame rates and what could not be measured", () => {
    const rows = healthRows(
      sample({ frameRate: 29.97, width: null, videoBitrateKbps: null, keyframeIntervalSeconds: null }),
    );
    expect(rows.map((row) => row.value)).toEqual(["—", "29.97 fps", "—", "Over 3 s"]);
  });
});

describe("healthWarnings", () => {
  it("has nothing to say about a stream set up as the guide says", () => {
    expect(healthWarnings(sample())).toEqual([]);
    expect(healthWarnings(sample({ keyframeIntervalSeconds: 2.2 }))).toEqual([]);
  });

  it("asks for a 2 s keyframe interval when it is longer, shorter or unknown", () => {
    for (const interval of [4, 1, null]) {
      expect(healthWarnings(sample({ keyframeIntervalSeconds: interval }))).toEqual([
        expect.stringContaining("keyframe interval to 2 s"),
      ]);
    }
  });

  it("warns about a very low bitrate", () => {
    expect(healthWarnings(sample({ videoBitrateKbps: 300 }))).toEqual([expect.stringContaining("bitrate is very low")]);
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
