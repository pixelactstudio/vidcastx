import { describe, expect, it } from "vitest";

import { parseStartTime } from "#app/lib/start-time";

describe("parseStartTime", () => {
  it("reads plain seconds", () => {
    expect(parseStartTime("90")).toBe(90);
    expect(parseStartTime(90)).toBe(90);
    expect(parseStartTime("0")).toBe(0);
  });

  it("rounds fractions down", () => {
    expect(parseStartTime("12.9")).toBe(12);
  });

  it("reads the 1h2m3s form with optional units", () => {
    expect(parseStartTime("1m30s")).toBe(90);
    expect(parseStartTime("1h2m3s")).toBe(3723);
    expect(parseStartTime("45s")).toBe(45);
    expect(parseStartTime("2m")).toBe(120);
  });

  it("reads clock times", () => {
    expect(parseStartTime("1:30")).toBe(90);
    expect(parseStartTime("1:02:03")).toBe(3723);
  });

  it("ignores anything that is not a time", () => {
    for (const raw of [undefined, null, "", "abc", "-5", -5, "1:2:3:4", "1:75", Number.NaN, Infinity, {}]) {
      expect(parseStartTime(raw)).toBeUndefined();
    }
  });

  it("caps absurd values", () => {
    expect(parseStartTime("99999999999")).toBeUndefined();
  });
});
