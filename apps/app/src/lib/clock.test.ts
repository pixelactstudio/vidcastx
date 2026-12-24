import { describe, expect, it } from "vitest";

import { formatClock, parseClock } from "./clock";

describe("clock", () => {
  it("formats and parses times", () => {
    expect(formatClock(62.5)).toBe("1:02.500");
    expect(formatClock(3723.25)).toBe("1:02:03.250");
    expect(parseClock("1:02.5")).toBe(62.5);
    expect(parseClock("1:02:03.250")).toBe(3723.25);
    expect(parseClock("62.5")).toBe(62.5);
    expect(parseClock("1:75")).toBeNull();
    expect(parseClock("soon")).toBeNull();
  });
});
