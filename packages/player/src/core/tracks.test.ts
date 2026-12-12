import { describe, expect, it } from "vitest";

import type { PlaybackMetadata } from "./metadata";
import { chapterCues, chapterIndexAt, formatTimestamp, playerTracks } from "./tracks";

const metadata: PlaybackMetadata = {
  playbackId: "pb_abc",
  title: "Demo",
  description: null,
  duration: 300,
  aspectRatio: "16:9",
  posterUrl: null,
  playbackUrl: "https://api.example.com/api/v1/playback/pb_abc/master.m3u8",
  storyboardUrl: "https://api.example.com/api/v1/playback/pb_abc/storyboard.vtt",
  chapters: [
    { start: 120, title: "Demo" },
    { start: 0, title: "Intro" },
    { start: 240, title: "Questions" },
  ],
  captions: [{ language: "en", label: "English", url: "https://api.example.com/captions/en.vtt" }],
  live: false,
  liveStatus: null,
  liveLatency: null,
  dvrWindowSeconds: 0,
  lastSessionEndedAt: null,
  recordingPlaybackId: null,
  recordingToken: null,
  webrtcUrl: null,
  callsToAction: [],
};

describe("chapterCues", () => {
  it("sorts the chapters and runs each one to the next, the last to the end of the video", () => {
    expect(chapterCues(metadata.chapters, 300)).toEqual([
      { startTime: 0, endTime: 120, text: "Intro" },
      { startTime: 120, endTime: 240, text: "Demo" },
      { startTime: 240, endTime: 300, text: "Questions" },
    ]);
  });

  it("leaves the last chapter open when the duration is unknown", () => {
    expect(chapterCues([{ start: 0, title: "Only" }], null)).toEqual([{ startTime: 0, text: "Only" }]);
    expect(chapterCues([{ start: 5, title: "Only" }], 0)).toEqual([{ startTime: 5, text: "Only" }]);
  });

  it("keeps one chapter per start time and drops chapters past the end", () => {
    expect(
      chapterCues(
        [
          { start: 0, title: "First" },
          { start: 0, title: "Duplicate" },
          { start: 60, title: "Second" },
          { start: 90, title: "After the end" },
        ],
        90,
      ),
    ).toEqual([
      { startTime: 0, endTime: 60, text: "First" },
      { startTime: 60, endTime: 90, text: "Second" },
    ]);
  });

  it("returns no cues for a video without chapters", () => {
    expect(chapterCues([], 300)).toEqual([]);
  });
});

describe("playerTracks", () => {
  it("adds a chapters track and the storyboard as the thumbnails track; captions stay in the stream", () => {
    expect(playerTracks(metadata)).toEqual({
      chapters: [
        { startTime: 0, endTime: 120, text: "Intro" },
        { startTime: 120, endTime: 240, text: "Demo" },
        { startTime: 240, endTime: 300, text: "Questions" },
      ],
      thumbnailsSrc: "https://api.example.com/api/v1/playback/pb_abc/storyboard.vtt",
    });
  });

  it("shows no thumbnails without a storyboard", () => {
    expect(playerTracks({ ...metadata, storyboardUrl: null, chapters: [] })).toEqual({
      chapters: [],
      thumbnailsSrc: null,
    });
  });
});

describe("chapterIndexAt", () => {
  const cues = chapterCues(metadata.chapters, 300);

  it("finds the chapter playing at a time", () => {
    expect(chapterIndexAt(cues, 0)).toBe(0);
    expect(chapterIndexAt(cues, 119.9)).toBe(0);
    expect(chapterIndexAt(cues, 120)).toBe(1);
    expect(chapterIndexAt(cues, 299)).toBe(2);
  });

  it("returns -1 before the first chapter and without chapters", () => {
    expect(chapterIndexAt(chapterCues([{ start: 10, title: "Late" }], 60), 5)).toBe(-1);
    expect(chapterIndexAt([], 42)).toBe(-1);
  });
});

describe("formatTimestamp", () => {
  it("formats like a video timestamp", () => {
    expect(formatTimestamp(0)).toBe("0:00");
    expect(formatTimestamp(5.9)).toBe("0:05");
    expect(formatTimestamp(750)).toBe("12:30");
    expect(formatTimestamp(3723)).toBe("1:02:03");
    expect(formatTimestamp(-3)).toBe("0:00");
  });
});
