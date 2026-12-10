import { describe, expect, it } from "vitest";

import { transcriptFileName, transcriptText } from "#app/features/watch/utils/transcript-file";

describe("transcript download (WEB-16)", () => {
  it("writes one timed line per segment under the title", () => {
    expect(
      transcriptText("Tour", [
        { start: 0, text: " Welcome. " },
        { start: 65, text: "Penguins." },
      ]),
    ).toBe("Tour\n\n[0:00] Welcome.\n[1:05] Penguins.\n");
  });

  it("names the file after the title", () => {
    expect(transcriptFileName("My talk (2026)")).toBe("my-talk-2026-transcript.txt");
    expect(transcriptFileName("Café déjà vu")).toBe("cafe-deja-vu-transcript.txt");
    expect(transcriptFileName("???")).toBe("video-transcript.txt");
  });
});
