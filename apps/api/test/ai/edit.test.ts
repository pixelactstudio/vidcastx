import { describe, expect, it } from "vitest";

import { checkChapters } from "../../src/ai/edit";
import { confidenceOf } from "../../src/ai/providers/openai-compatible";

describe("checkChapters", () => {
  it("sorts by start, trims titles and drops fractions of a second", () => {
    expect(
      checkChapters(
        [
          { start: 61.7, title: " Pricing " },
          { start: 0, title: "Intro" },
        ],
        120,
      ),
    ).toEqual({
      ok: true,
      chapters: [
        { start: 0, title: "Intro" },
        { start: 61, title: "Pricing" },
      ],
    });
  });

  it("refuses a blank title, a shared start and a start past the end", () => {
    expect(checkChapters([{ start: 0, title: "  " }], 10).ok).toBe(false);
    expect(
      checkChapters(
        [
          { start: 4.1, title: "A" },
          { start: 4.9, title: "B" },
        ],
        10,
      ).ok,
    ).toBe(false);
    expect(checkChapters([{ start: 10, title: "Late" }], 10).ok).toBe(false);
    expect(checkChapters([{ start: 10, title: "Unknown length" }], null).ok).toBe(true);
  });
});

describe("confidenceOf", () => {
  it("weighs each segment's likelihood by its length", () => {
    expect(
      confidenceOf([
        { start: 0, end: 3, avg_logprob: 0 },
        { start: 3, end: 4, avg_logprob: Math.log(0.6) },
      ]),
    ).toBeCloseTo(0.9);
    expect(confidenceOf([{ start: 0, end: 3 }])).toBeNull();
  });
});
