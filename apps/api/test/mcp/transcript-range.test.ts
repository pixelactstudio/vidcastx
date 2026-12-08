import { segmentsInRange } from "@server/modules/mcp/transcript-range";
import { describe, expect, it } from "vitest";

const segments = [
  { start: 0, end: 4, text: "Welcome." },
  { start: 4, end: 9.5, text: "Orange penguins." },
  { start: 9.5, end: 12, text: "Goodbye." },
];

describe("segmentsInRange", () => {
  it("keeps every segment for an open range", () => {
    expect(segmentsInRange(segments, {})).toEqual(segments);
  });

  it("keeps segments that overlap the range, even partly", () => {
    expect(segmentsInRange(segments, { from: 5, to: 10 }).map((s) => s.text)).toEqual([
      "Orange penguins.",
      "Goodbye.",
    ]);
  });

  it("leaves out a segment that ends where the range starts", () => {
    expect(segmentsInRange(segments, { from: 4 }).map((s) => s.text)).toEqual(["Orange penguins.", "Goodbye."]);
  });

  it("leaves out a segment that starts where the range ends", () => {
    expect(segmentsInRange(segments, { to: 4 }).map((s) => s.text)).toEqual(["Welcome."]);
  });

  it("is empty past the end", () => {
    expect(segmentsInRange(segments, { from: 60 })).toEqual([]);
  });
});
