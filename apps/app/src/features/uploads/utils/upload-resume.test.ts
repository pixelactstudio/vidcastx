import { describe, expect, it } from "vitest";

import type { ResumableUpload } from "./upload-resume";
import {
  interruptedUploads,
  isSameFile,
  parseResumable,
  removeResumable,
  RESUME_MAX_AGE_MS,
  resumeAction,
  shouldWarnBeforeLeaving,
  upsertResumable,
} from "./upload-resume";

const NOW = 1_800_000_000_000;

function upload(overrides: Partial<ResumableUpload> = {}): ResumableUpload {
  return {
    videoId: "vid_1",
    uploadId: "up_1",
    key: "org_1/raw/vid_1",
    title: "All hands",
    filename: "all-hands.mp4",
    size: 4_000_000_000,
    lastModified: 1_700_000_000_000,
    savedAt: NOW - 1000,
    ...overrides,
  };
}

describe("parseResumable (WEB-05)", () => {
  it("reads what was stored", () => {
    expect(parseResumable(JSON.stringify([upload()]), NOW)).toEqual([upload()]);
  });

  it("drops expired, malformed and foreign entries", () => {
    const stored = [
      upload({ savedAt: NOW - RESUME_MAX_AGE_MS }),
      { videoId: "vid_2" },
      "x",
      upload({ videoId: "vid_3" }),
    ];
    expect(parseResumable(JSON.stringify(stored), NOW).map((entry) => entry.videoId)).toEqual(["vid_3"]);
  });

  it("starts empty from nothing, a non-list or broken JSON", () => {
    expect(parseResumable(null, NOW)).toEqual([]);
    expect(parseResumable("{}", NOW)).toEqual([]);
    expect(parseResumable("{not json", NOW)).toEqual([]);
  });
});

describe("resumable list", () => {
  it("keeps one record per video, newest first", () => {
    const list = upsertResumable([upload(), upload({ videoId: "vid_2" })], upload({ uploadId: "up_9" }));
    expect(list.map((entry) => [entry.videoId, entry.uploadId])).toEqual([
      ["vid_1", "up_9"],
      ["vid_2", "up_1"],
    ]);
    expect(removeResumable(list, "vid_1").map((entry) => entry.videoId)).toEqual(["vid_2"]);
  });

  it("offers only uploads that are not running in this tab", () => {
    const list = [upload(), upload({ videoId: "vid_2" })];
    expect(interruptedUploads(list, new Set(["vid_1"])).map((entry) => entry.videoId)).toEqual(["vid_2"]);
  });

  it("recognises the same file by name, size and modification time", () => {
    const file = { name: "all-hands.mp4", size: 4_000_000_000, lastModified: 1_700_000_000_000 };
    expect(isSameFile(upload(), file)).toBe(true);
    expect(isSameFile(upload(), { ...file, size: 1 })).toBe(false);
    expect(isSameFile(upload(), { ...file, lastModified: 2 })).toBe(false);
    expect(isSameFile(upload(), { ...file, name: "other.mp4" })).toBe(false);
  });
});

describe("resumeAction", () => {
  it("resumes only a video that is still a draft", () => {
    expect(resumeAction("draft")).toBe("resume");
    expect(resumeAction("queued")).toBe("forget");
    expect(resumeAction("ready")).toBe("forget");
    expect(resumeAction("failed")).toBe("forget");
    expect(resumeAction(null)).toBe("forget");
  });
});

describe("shouldWarnBeforeLeaving", () => {
  it("warns while anything is still on its way", () => {
    expect(shouldWarnBeforeLeaving(["complete", "uploading"])).toBe(true);
    expect(shouldWarnBeforeLeaving(["creating"])).toBe(true);
    expect(shouldWarnBeforeLeaving(["queued"])).toBe(true);
    expect(shouldWarnBeforeLeaving(["complete", "error", "cancelled"])).toBe(false);
    expect(shouldWarnBeforeLeaving([])).toBe(false);
  });
});
