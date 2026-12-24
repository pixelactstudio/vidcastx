import { describe, expect, it } from "vitest";

import { downloadProgress, encodeProgress, transcodeProgress, uploadProgress } from "./progress";

describe("job progress", () => {
  it("maps ffmpeg progress into the 10-90 band", () => {
    expect(transcodeProgress(0)).toBe(10);
    expect(transcodeProgress(50)).toBe(50);
    expect(transcodeProgress(100)).toBe(90);
  });

  it("reports the download as 5", () => {
    expect(downloadProgress()).toBe(5);
  });

  it("advances upload progress through 90-99 as files finish", () => {
    expect(uploadProgress(0, 10)).toBe(90);
    expect(uploadProgress(5, 10)).toBe(94);
    expect(uploadProgress(10, 10)).toBe(99);
  });

  it("never decreases while files upload", () => {
    const values = Array.from({ length: 12 }, (_, index) => uploadProgress(index + 1, 12));
    expect(values).toEqual(values.toSorted((a, b) => a - b));
    expect(Math.max(...values)).toBeLessThan(100);
  });

  it("survives an empty output directory", () => {
    expect(uploadProgress(0, 0)).toBe(99);
  });

  it("starts the upload band exactly where transcoding ends", () => {
    expect(uploadProgress(0, 4)).toBe(transcodeProgress(100));
  });

  it("splits the transcode band between the passes and gives each rendition its own percentage", () => {
    const passes = [
      { names: ["720p"], share: 0.25 },
      { names: ["1080p", "480p"], share: 0.75 },
    ];
    expect(encodeProgress(passes, 0, 40)).toEqual({ percent: 18, renditions: { "720p": 40, "1080p": 0, "480p": 0 } });
    expect(encodeProgress(passes, 1, 100)).toEqual({
      percent: 90,
      renditions: { "720p": 100, "1080p": 100, "480p": 100 },
    });
  });
});
