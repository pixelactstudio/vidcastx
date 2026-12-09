import { describe, expect, it } from "vitest";

import { extractAudioArgs } from "./audio";

describe("extractAudioArgs", () => {
  it("joins the segments and keeps their first audio stream as mono 16 kHz WAV", () => {
    const args = extractAudioArgs(["/out/a.ts", "/out/b.ts"], "/out/chunk.wav");
    expect(args).toContain("concat:/out/a.ts|/out/b.ts");
    expect(args.join(" ")).toContain("-vn -map 0:a:0 -ac 1 -ar 16000 -c:a pcm_s16le -f wav /out/chunk.wav");
    expect(args.at(-1)).toBe("/out/chunk.wav");
  });
});
