import { describe, expect, it } from "vitest";

import { parseStartTime } from "./start-time";

describe("parseStartTime", () => {
  it("reads plain seconds", () => {
    expect(parseStartTime("90")).toBe(90);
    expect(parseStartTime(" 12.5 ")).toBe(12.5);
    expect(parseStartTime("0")).toBe(0);
  });

  it("reads a clock", () => {
    expect(parseStartTime("1:30")).toBe(90);
    expect(parseStartTime("1:02:03")).toBe(3723);
    expect(parseStartTime("0:05.5")).toBe(5.5);
  });

  it("reads units like a YouTube link", () => {
    expect(parseStartTime("1m30s")).toBe(90);
    expect(parseStartTime("1h2m")).toBe(3720);
    expect(parseStartTime("45S")).toBe(45);
    expect(parseStartTime("2h")).toBe(7200);
  });

  it("returns null for nothing or nonsense", () => {
    expect(parseStartTime(null)).toBeNull();
    expect(parseStartTime(undefined)).toBeNull();
    expect(parseStartTime("")).toBeNull();
    expect(parseStartTime("soon")).toBeNull();
    expect(parseStartTime("-5")).toBeNull();
    expect(parseStartTime("1:75")).toBeNull();
    expect(parseStartTime("1:60:00")).toBeNull();
  });
});
