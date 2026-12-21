import { expect, test } from "vitest";

import { renditionSummary, sourceText } from "./video-facts";

test("describes the source with what is known", () => {
  const source = { codec: "h264", width: 3840, height: 2160, fps: 29.97003, bytes: 1_073_741_824 };
  expect(sourceText(source, null)).toBe("3840×2160 · H.264 · 29.97 fps · 1.0 GB");
  expect(sourceText({ ...source, codec: "dnxhd", fps: 0, bytes: 0 }, null)).toBe("3840×2160 · dnxhd");
  expect(sourceText(null, "1920x1080")).toBe("1920×1080");
  expect(sourceText(null, null)).toBeNull();
});

test("sums up the ladder", () => {
  expect(renditionSummary(["1080p", "720p", "480p", "360p"])).toBe("1080p · 4 renditions");
  expect(renditionSummary(["720p60"])).toBe("720p60 · 1 rendition");
  expect(renditionSummary([])).toBeNull();
});
