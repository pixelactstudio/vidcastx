import type { TranscriptSegment } from "@server/ai/types";
import { chunkTranscript } from "@server/ai/chunking";
import { describe, expect, it } from "bun:test";

/** Consecutive segments of `seconds` each, texts "s0", "s1", … */
function evenSegments(count: number, seconds: number): TranscriptSegment[] {
  return Array.from({ length: count }, (_, i) => ({
    start: i * seconds,
    end: (i + 1) * seconds,
    text: `s${String(i)}`,
  }));
}

describe("chunkTranscript", () => {
  it("groups segments into windows of at least 30 seconds", () => {
    const chunks = chunkTranscript(evenSegments(9, 10));

    expect(chunks).toEqual([
      { start: 0, end: 30, text: "s0 s1 s2" },
      { start: 30, end: 60, text: "s3 s4 s5" },
      { start: 60, end: 90, text: "s6 s7 s8" },
    ]);
  });

  it("keeps a short tail as its own chunk", () => {
    const chunks = chunkTranscript(evenSegments(4, 10));

    expect(chunks.map((c) => [c.start, c.end])).toEqual([
      [0, 30],
      [30, 40],
    ]);
  });

  it("closes a window before it would pass 60 seconds", () => {
    const chunks = chunkTranscript([
      { start: 0, end: 25, text: "a" },
      { start: 25, end: 70, text: "b" },
      { start: 70, end: 80, text: "c" },
    ]);

    expect(chunks.map((c) => c.text)).toEqual(["a", "b", "c"]);
  });

  it("trims text and skips empty segments", () => {
    const chunks = chunkTranscript([
      { start: 0, end: 5, text: "  hello " },
      { start: 5, end: 10, text: "   " },
      { start: 10, end: 15, text: "world" },
    ]);

    expect(chunks).toEqual([{ start: 0, end: 15, text: "hello world" }]);
  });

  it("returns nothing for an empty transcript", () => {
    expect(chunkTranscript([])).toEqual([]);
  });
});
