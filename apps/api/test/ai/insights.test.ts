import { InsightsFormatError, parseInsights } from "@server/ai/insights";
import { describe, expect, it } from "bun:test";

function reply(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    short_summary: "A tour of the studio.",
    summary: "The host walks through the studio.",
    key_points: ["Lighting matters"],
    topics: ["video"],
    chapters: [
      { start_seconds: 0, title: "Intro" },
      { start_seconds: 60, title: "Lighting" },
    ],
    ...overrides,
  });
}

describe("parseInsights", () => {
  it("maps the model's JSON onto insights", () => {
    expect(parseInsights(reply(), 120)).toEqual({
      shortSummary: "A tour of the studio.",
      summary: "The host walks through the studio.",
      keyPoints: ["Lighting matters"],
      topics: ["video"],
      chapters: [
        { start: 0, title: "Intro" },
        { start: 60, title: "Lighting" },
      ],
    });
  });

  it("sorts chapters, rounds their starts and drops ones at or past the end", () => {
    const chapters = parseInsights(
      reply({
        chapters: [
          { start_seconds: 90.6, title: "Wrap-up" },
          { start_seconds: 0, title: "Intro" },
          { start_seconds: 120, title: "After the end" },
          { start_seconds: 500, title: "Hallucinated" },
        ],
      }),
      120,
    ).chapters;

    expect(chapters).toEqual([
      { start: 0, title: "Intro" },
      { start: 91, title: "Wrap-up" },
    ]);
  });

  it("starts the first chapter at zero and drops duplicates and blank titles", () => {
    const chapters = parseInsights(
      reply({
        chapters: [
          { start_seconds: 12, title: "Hello" },
          { start_seconds: 12, title: "Hello again" },
          { start_seconds: 30, title: "   " },
          { start_seconds: -5, title: "Negative" },
        ],
      }),
      120,
    ).chapters;

    expect(chapters).toEqual([
      { start: 0, title: "Negative" },
      { start: 12, title: "Hello" },
    ]);
  });

  it("rejects text that is not JSON", () => {
    expect(() => parseInsights("Sure! Here are your chapters", 120)).toThrow(InsightsFormatError);
  });

  it("rejects JSON missing required fields", () => {
    expect(() => parseInsights(JSON.stringify({ summary: "x" }), 120)).toThrow(InsightsFormatError);
  });
});
