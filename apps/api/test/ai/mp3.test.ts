import { mp3Duration, readFrame, splitMp3 } from "@server/ai/mp3";
import { describe, expect, it } from "vitest";

/** One MPEG-2 Layer III frame at 24 kb/s, 16 kHz, mono: 108 bytes, 36 ms (the transcoder's speech track). */
function frame(fill: number): Uint8Array {
  const bytes = new Uint8Array(108).fill(fill);
  bytes.set([0xff, 0xf3, 0x38, 0xc4]);
  return bytes;
}

/** An ID3v2 tag with `size` bytes of body, then `count` frames. */
function mp3(count: number, size = 20): Uint8Array {
  const tag = new Uint8Array(10 + size);
  tag.set([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, size]);
  const parts = [tag, ...Array.from({ length: count }, (_, index) => frame(index % 200))];
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

describe("MP3 splitting (AI-07)", () => {
  it("reads a frame header", () => {
    expect(readFrame(frame(0), 0)).toEqual({ offset: 0, length: 108, seconds: 0.036 });
    expect(readFrame(new Uint8Array([0x00, 0x11, 0x22, 0x33]), 0)).toBeNull();
  });

  it("measures the duration from the frames, skipping the ID3 tag", () => {
    expect(mp3Duration(mp3(1000))).toBeCloseTo(36, 6);
  });

  it("keeps a short file whole", () => {
    const file = mp3(100);
    const pieces = splitMp3(file, 600);
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.bytes).toEqual(file);
    expect(pieces[0]?.startSeconds).toBe(0);
    expect(pieces[0]?.durationSeconds).toBeCloseTo(3.6, 6);
  });

  it("cuts a long file at frame boundaries with exact start times", () => {
    const chunks = splitMp3(mp3(1000), 10);
    expect(chunks.map((chunk) => chunk.bytes.length / 108)).toEqual([277, 277, 277, 169]);
    expect(chunks.map((chunk) => chunk.startSeconds)).toEqual([
      0,
      expect.closeTo(9.972, 6),
      expect.closeTo(19.944, 6),
      expect.closeTo(29.916, 6),
    ]);
    for (const chunk of chunks) {
      expect(chunk.durationSeconds).toBeLessThanOrEqual(10);
      expect(readFrame(chunk.bytes, 0)).not.toBeNull();
    }
  });

  it("returns an unreadable file whole", () => {
    const junk = new Uint8Array([1, 2, 3, 4, 5]);
    expect(splitMp3(junk, 10)).toEqual([{ bytes: junk, startSeconds: 0, durationSeconds: 0 }]);
  });
});
