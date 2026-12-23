import { describe, expect, it } from "vitest";

import {
  cssAspectRatio,
  FAILURE_MESSAGES,
  failureForStatus,
  parsePlaybackMetadata,
  PlaybackMetadataError,
} from "./metadata";

/** A response as `GET /api/v1/playback/:playbackId` sends it for a signed video. */
const signedResponse = {
  playbackId: "pb_abc123",
  title: "Quarterly review",
  description: "The numbers",
  status: "ready",
  duration: 125.4,
  resolution: "1920x1080",
  aspectRatio: "16:9",
  posterUrl: "https://api.example.com/api/v1/playback/pb_abc123/thumbnail.jpg?token=t",
  previewUrl: "https://api.example.com/api/v1/playback/pb_abc123/preview.webm?token=t",
  playbackUrl: "https://api.example.com/api/v1/playback/pb_abc123/master.m3u8?token=t",
  createdAt: "2026-12-01T10:00:00.000Z",
  chapters: [
    { start: 0, title: "Intro" },
    { start: 42, title: "Revenue" },
  ],
  captions: [{ language: "en", label: "English", url: "https://api.example.com/captions/en.vtt?token=t" }],
  storyboardUrl: "https://api.example.com/api/v1/playback/pb_abc123/storyboard.vtt?token=t",
};

describe("parsePlaybackMetadata", () => {
  it("keeps what the player uses and nothing else", () => {
    expect(parsePlaybackMetadata(signedResponse)).toEqual({
      playbackId: "pb_abc123",
      title: "Quarterly review",
      description: "The numbers",
      duration: 125.4,
      aspectRatio: "16:9",
      posterUrl: signedResponse.posterUrl,
      playbackUrl: signedResponse.playbackUrl,
      storyboardUrl: signedResponse.storyboardUrl,
      chapters: [
        { start: 0, title: "Intro" },
        { start: 42, title: "Revenue" },
      ],
      captions: [{ language: "en", label: "English", url: "https://api.example.com/captions/en.vtt?token=t" }],
      live: false,
      liveStatus: null,
      liveLatency: null,
      dvrWindowSeconds: 0,
      lastSessionEndedAt: null,
      recordingPlaybackId: null,
      recordingToken: null,
      webrtcUrl: null,
      callsToAction: [],
    });
  });

  it("reads a video without storyboard, chapters or captions (an API before storyboards)", () => {
    const metadata = parsePlaybackMetadata({
      playbackId: "pb_x",
      title: "Plain",
      description: null,
      duration: null,
      aspectRatio: null,
      posterUrl: null,
      playbackUrl: null,
    });
    expect(metadata).toEqual({
      playbackId: "pb_x",
      title: "Plain",
      description: null,
      duration: null,
      aspectRatio: null,
      posterUrl: null,
      playbackUrl: null,
      storyboardUrl: null,
      chapters: [],
      captions: [],
      live: false,
      liveStatus: null,
      liveLatency: null,
      dvrWindowSeconds: 0,
      lastSessionEndedAt: null,
      recordingPlaybackId: null,
      recordingToken: null,
      webrtcUrl: null,
      callsToAction: [],
    });
  });

  it("treats an explicit null or empty storyboard as no thumbnails", () => {
    expect(parsePlaybackMetadata({ ...signedResponse, storyboardUrl: null }).storyboardUrl).toBeNull();
    expect(parsePlaybackMetadata({ ...signedResponse, storyboardUrl: "" }).storyboardUrl).toBeNull();
  });

  it("skips malformed chapters and captions instead of failing the video", () => {
    const metadata = parsePlaybackMetadata({
      ...signedResponse,
      chapters: [{ start: "0", title: "Bad" }, null, { start: -1, title: "Negative" }, { start: 10, title: "Good" }],
      captions: [{ language: "en" }, "nope", { language: "de", label: "Deutsch", url: "https://x/de.vtt" }],
    });
    expect(metadata.chapters).toEqual([{ start: 10, title: "Good" }]);
    expect(metadata.captions).toEqual([{ language: "de", label: "Deutsch", url: "https://x/de.vtt" }]);
  });

  it("reads a video's calls to action and skips unsafe or malformed ones", () => {
    const overlay = {
      id: "cta_1",
      placement: "overlay",
      text: "Get the course",
      buttonLabel: "Enroll",
      url: "https://example.com/course",
      startSeconds: 10,
      endSeconds: 20,
    };
    const metadata = parsePlaybackMetadata({
      ...signedResponse,
      callsToAction: [
        overlay,
        { ...overlay, id: "cta_2", url: "javascript:alert(1)" },
        { ...overlay, id: "cta_3", startSeconds: null },
        { ...overlay, id: "cta_4", buttonLabel: " " },
        { ...overlay, id: "cta_5", placement: "end", startSeconds: null, endSeconds: null },
        "nope",
      ],
    });
    expect(metadata.callsToAction).toEqual([
      overlay,
      { ...overlay, id: "cta_5", placement: "end", startSeconds: null, endSeconds: null },
    ]);
  });

  it("gives a live stream no calls to action", () => {
    const metadata = parsePlaybackMetadata({
      ...signedResponse,
      live: true,
      callsToAction: [
        { id: "cta_1", placement: "end", text: "", buttonLabel: "Go", url: "https://x.example", startSeconds: null },
      ],
    });
    expect(metadata.callsToAction).toEqual([]);
  });

  it("ignores a duration that is not a finite number", () => {
    expect(parsePlaybackMetadata({ ...signedResponse, duration: "12" }).duration).toBeNull();
  });

  it("refuses a body that is not playback metadata", () => {
    expect(() => parsePlaybackMetadata(null)).toThrow(PlaybackMetadataError);
    expect(() => parsePlaybackMetadata([])).toThrow(PlaybackMetadataError);
    expect(() => parsePlaybackMetadata({ error: "Playback not found" })).toThrow(/"playbackId" must be a string/);
    expect(() => parsePlaybackMetadata({ playbackId: "pb_x" })).toThrow(/"title" must be a string/);
  });
});

/** A response for a signed live stream, as L4 sends it: no duration, chapters or captions. */
const liveResponse = {
  playbackId: "pb_live1",
  title: "Launch event",
  description: null,
  duration: null,
  aspectRatio: "16:9",
  posterUrl: null,
  playbackUrl: "https://api.example.com/api/v1/playback/pb_live1/master.m3u8?token=t",
  storyboardUrl: null,
  chapters: [],
  captions: [],
  live: true,
  liveStatus: "active",
  liveLatency: "standard",
  dvrWindowSeconds: 0,
  lastSessionEndedAt: null,
  recordingPlaybackId: null,
  recordingToken: null,
  webrtcUrl: null,
};

describe("parsePlaybackMetadata for live streams", () => {
  it("reads the live fields", () => {
    const metadata = parsePlaybackMetadata(liveResponse);
    expect(metadata).toMatchObject({
      live: true,
      liveStatus: "active",
      lastSessionEndedAt: null,
      recordingPlaybackId: null,
      recordingToken: null,
      duration: null,
      playbackUrl: liveResponse.playbackUrl,
    });
  });

  it("reads an ended stream with its recording", () => {
    const metadata = parsePlaybackMetadata({
      ...liveResponse,
      liveStatus: "idle",
      playbackUrl: null,
      lastSessionEndedAt: "2026-12-09T10:00:00.000Z",
      recordingPlaybackId: "pb_rec1",
    });
    expect(metadata).toMatchObject({
      live: true,
      liveStatus: "idle",
      playbackUrl: null,
      lastSessionEndedAt: "2026-12-09T10:00:00.000Z",
      recordingPlaybackId: "pb_rec1",
    });
  });

  it("reads the DVR window, and treats a missing or broken one as none", () => {
    expect(parsePlaybackMetadata({ ...liveResponse, dvrWindowSeconds: 1800 }).dvrWindowSeconds).toBe(1800);
    const { dvrWindowSeconds: _omitted, ...beforeDvr } = liveResponse;
    expect(parsePlaybackMetadata(beforeDvr).dvrWindowSeconds).toBe(0);
    expect(parsePlaybackMetadata({ ...liveResponse, dvrWindowSeconds: "600" }).dvrWindowSeconds).toBe(0);
    expect(parsePlaybackMetadata({ ...liveResponse, dvrWindowSeconds: -5 }).dvrWindowSeconds).toBe(0);
  });

  it("reads the signed recording's token", () => {
    const metadata = parsePlaybackMetadata({
      ...liveResponse,
      liveStatus: "idle",
      playbackUrl: null,
      lastSessionEndedAt: "2026-12-09T10:00:00.000Z",
      recordingPlaybackId: "pb_rec1",
      recordingToken: "rec.jwt",
    });
    expect(metadata).toMatchObject({ recordingPlaybackId: "pb_rec1", recordingToken: "rec.jwt" });
  });

  it("reads a public recording (no token) and drops a token without a usable recording", () => {
    const ended = {
      ...liveResponse,
      liveStatus: "idle",
      playbackUrl: null,
      lastSessionEndedAt: "2026-12-09T10:00:00.000Z",
    };
    expect(
      parsePlaybackMetadata({ ...ended, recordingPlaybackId: "pb_rec1", recordingToken: null }).recordingToken,
    ).toBeNull();
    expect(
      parsePlaybackMetadata({ ...ended, recordingPlaybackId: null, recordingToken: "rec.jwt" }).recordingToken,
    ).toBeNull();
    expect(
      parsePlaybackMetadata({ ...ended, recordingPlaybackId: "vid_x", recordingToken: "rec.jwt" }).recordingToken,
    ).toBeNull();
  });

  it("reads the session's latency, and drops one it does not know", () => {
    expect(parsePlaybackMetadata({ ...liveResponse, liveLatency: "low" }).liveLatency).toBe("low");
    expect(parsePlaybackMetadata({ ...liveResponse, liveLatency: "ultra" }).liveLatency).toBeNull();
    expect(parsePlaybackMetadata({ ...liveResponse, liveLatency: undefined }).liveLatency).toBeNull();
  });

  it("reads the WebRTC endpoint of a live stream, and never one for a video", () => {
    const whep = "https://api.example.com/api/v1/playback/pb_live1/whep?token=t";
    expect(parsePlaybackMetadata({ ...liveResponse, webrtcUrl: whep }).webrtcUrl).toBe(whep);
    expect(parsePlaybackMetadata({ ...liveResponse, webrtcUrl: "" }).webrtcUrl).toBeNull();
    expect(parsePlaybackMetadata({ ...liveResponse, webrtcUrl: 42 }).webrtcUrl).toBeNull();
    expect(parsePlaybackMetadata({ ...liveResponse, live: false, webrtcUrl: whep }).webrtcUrl).toBeNull();
  });

  it("drops an unknown status and a recording ID that is not a playback ID", () => {
    const metadata = parsePlaybackMetadata({ ...liveResponse, liveStatus: "paused", recordingPlaybackId: "vid_x" });
    expect(metadata.liveStatus).toBeNull();
    expect(metadata.recordingPlaybackId).toBeNull();
  });

  it("treats anything but live: true as a video, whatever else is sent", () => {
    for (const live of [false, "true", 1, null, undefined]) {
      expect(parsePlaybackMetadata({ ...liveResponse, live })).toMatchObject({
        live: false,
        liveStatus: null,
        liveLatency: null,
        dvrWindowSeconds: 0,
        lastSessionEndedAt: null,
        recordingPlaybackId: null,
        recordingToken: null,
        webrtcUrl: null,
      });
    }
  });
});

describe("failureForStatus", () => {
  it("names what each refusal of the playback API means", () => {
    expect(failureForStatus(404)).toBe("not-found");
    expect(failureForStatus(401)).toBe("needs-token");
    expect(failureForStatus(403)).toBe("bad-token");
    expect(failureForStatus(500)).toBe("unavailable");
    expect(failureForStatus(429)).toBe("unavailable");
  });

  it("has a message for every failure", () => {
    for (const failure of ["not-found", "needs-token", "bad-token", "not-ready", "unavailable"] as const) {
      expect(FAILURE_MESSAGES[failure].title).not.toBe("");
    }
  });
});

describe("cssAspectRatio", () => {
  it("turns the API's ratio into a CSS aspect-ratio", () => {
    expect(cssAspectRatio("16:9")).toBe("16 / 9");
    expect(cssAspectRatio("9:16")).toBe("9 / 16");
    expect(cssAspectRatio("1.85:1")).toBe("1.85 / 1");
    expect(cssAspectRatio("4/3")).toBe("4 / 3");
    expect(cssAspectRatio("1.7778")).toBe("1.7778");
  });

  it("returns null for a missing or unusable ratio", () => {
    expect(cssAspectRatio(null)).toBeNull();
    expect(cssAspectRatio("")).toBeNull();
    expect(cssAspectRatio("0:9")).toBeNull();
    expect(cssAspectRatio("wide")).toBeNull();
    expect(cssAspectRatio("-1")).toBeNull();
  });
});
