import { describe, expect, it } from "vitest";

import { activeCueIndex, cuesProblem, formatCueClock, nextCue, parseCueClock } from "./cues";

describe("cue clock", () => {
  it("formats and parses times", () => {
    expect(formatCueClock(62.5)).toBe("1:02.500");
    expect(formatCueClock(3723.25)).toBe("1:02:03.250");
    expect(parseCueClock("1:02.5")).toBe(62.5);
    expect(parseCueClock("1:02:03.250")).toBe(3723.25);
    expect(parseCueClock("62.5")).toBe(62.5);
    expect(parseCueClock("1:75")).toBeNull();
    expect(parseCueClock("soon")).toBeNull();
  });
});

describe("cue editing helpers", () => {
  const cues = [
    { start: 0, end: 2, text: "One" },
    { start: 2, end: 4, text: "Two" },
  ];

  it("finds the cue playing now", () => {
    expect(activeCueIndex(cues, 2.5)).toBe(1);
    expect(activeCueIndex(cues, 9)).toBe(-1);
  });

  it("explains what blocks saving", () => {
    expect(cuesProblem(cues)).toBeNull();
    expect(cuesProblem([])).toBe("Add at least one cue");
    expect(cuesProblem([{ start: 3, end: 1, text: "x" }])).toBe("Cue 1 must end after it starts");
  });

  it("adds a cue after the last one", () => {
    expect(nextCue(cues, 1)).toEqual({ start: 4, end: 6, text: "" });
    expect(nextCue(cues, 10)).toEqual({ start: 10, end: 12, text: "" });
  });
});
