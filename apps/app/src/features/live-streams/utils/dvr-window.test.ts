import { describe, expect, it } from "vitest";

import { formatDvrWindow } from "#app/features/live-streams/utils/dvr-window";

describe("formatDvrWindow", () => {
  it("says Off for no window", () => {
    expect(formatDvrWindow(0)).toBe("Off");
  });

  it("uses the largest whole unit", () => {
    expect(formatDvrWindow(14_400)).toBe("4 h");
    expect(formatDvrWindow(1800)).toBe("30 min");
    expect(formatDvrWindow(5400)).toBe("90 min");
    expect(formatDvrWindow(45)).toBe("45 s");
  });
});
