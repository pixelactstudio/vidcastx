import { describe, expect, it } from "vitest";

import type { LiveMetadata, LiveView } from "./live";
import { HlsResume, hlsResumePosition, webrtcSeekBehind } from "./dvr";
import {
  isLiveStatus,
  LIVE_MESSAGES,
  liveEngineConfig,
  liveHlsSource,
  livePollDelay,
  liveTransport,
  liveView,
  MAX_RECONNECT_ATTEMPTS,
  needsLiveReload,
  reconnectDelay,
  shouldStartLive,
} from "./live";

const MASTER = "https://api.example.com/api/v1/playback/pb_live1/master.m3u8";
const WHEP = "https://api.example.com/api/v1/playback/pb_live1/whep";

/** A live stream that has never been on air. */
const neverLive: LiveMetadata = {
  live: true,
  liveStatus: "idle",
  liveLatency: null,
  playbackUrl: null,
  lastSessionEndedAt: null,
  recordingPlaybackId: null,
  recordingToken: null,
  webrtcUrl: null,
};

describe("liveView", () => {
  it("waits while the stream has never been on air", () => {
    expect(liveView(neverLive)).toEqual({ kind: "waiting" });
  });

  it("waits while the encoder is connected but nothing is out yet", () => {
    expect(liveView({ ...neverLive, liveStatus: "connected" })).toEqual({ kind: "waiting" });
  });

  it("plays the master playlist while the stream is active", () => {
    expect(liveView({ ...neverLive, liveStatus: "active", playbackUrl: MASTER })).toEqual({
      kind: "live",
      playbackUrl: MASTER,
      webrtcUrl: null,
    });
  });

  it("offers WebRTC next to the playlist when the stream has it", () => {
    expect(liveView({ ...neverLive, liveStatus: "active", playbackUrl: MASTER, webrtcUrl: WHEP })).toEqual({
      kind: "live",
      playbackUrl: MASTER,
      webrtcUrl: WHEP,
    });
  });

  it("keeps waiting when the API says active but hands out no playlist", () => {
    expect(liveView({ ...neverLive, liveStatus: "active" })).toEqual({ kind: "waiting" });
  });

  it("reconnects while the encoder is inside its reconnect window", () => {
    expect(liveView({ ...neverLive, liveStatus: "disconnected", playbackUrl: MASTER })).toEqual({
      kind: "reconnecting",
      playbackUrl: MASTER,
    });
    expect(liveView({ ...neverLive, liveStatus: "disconnected" })).toEqual({ kind: "reconnecting", playbackUrl: null });
  });

  it("shows the ended screen once a session ended and the stream is idle again", () => {
    const ended = { ...neverLive, lastSessionEndedAt: "2026-12-09T10:00:00.000Z" };
    expect(liveView(ended)).toEqual({ kind: "ended", recording: null });
    expect(liveView({ ...ended, recordingPlaybackId: "pb_rec1" })).toEqual({
      kind: "ended",
      recording: { playbackId: "pb_rec1", token: null },
    });
  });

  it("hands over the signed recording's own token, not the stream's", () => {
    const ended = {
      ...neverLive,
      lastSessionEndedAt: "2026-12-09T10:00:00.000Z",
      recordingPlaybackId: "pb_rec1",
      recordingToken: "rec.jwt",
    };
    expect(liveView(ended)).toEqual({ kind: "ended", recording: { playbackId: "pb_rec1", token: "rec.jwt" } });
  });

  it("ignores a recording token without a recording", () => {
    const ended = { ...neverLive, lastSessionEndedAt: "2026-12-09T10:00:00.000Z", recordingToken: "rec.jwt" };
    expect(liveView(ended)).toEqual({ kind: "ended", recording: null });
  });

  it("waits again, not ended, when the next session's encoder connects", () => {
    // lastSessionEndedAt is null while a session is open; connected means a new one is starting.
    expect(liveView({ ...neverLive, liveStatus: "connected", recordingPlaybackId: "pb_rec1" })).toEqual({
      kind: "waiting",
    });
  });

  it("shows the disabled screen whatever else the metadata says", () => {
    expect(
      liveView({
        ...neverLive,
        liveStatus: "disabled",
        playbackUrl: MASTER,
        lastSessionEndedAt: "2026-12-09T10:00:00.000Z",
      }),
    ).toEqual({ kind: "disabled" });
  });
});

describe("isLiveStatus", () => {
  it("accepts the five statuses and nothing else", () => {
    for (const status of ["idle", "connected", "active", "disconnected", "disabled"]) {
      expect(isLiveStatus(status)).toBe(true);
    }
    expect(isLiveStatus("ready")).toBe(false);
    expect(isLiveStatus(null)).toBe(false);
    expect(isLiveStatus(1)).toBe(false);
  });
});

describe("LIVE_MESSAGES", () => {
  it("has a message for every screen", () => {
    for (const kind of ["waiting", "reconnecting", "ended", "disabled"] as const) {
      expect(LIVE_MESSAGES[kind].title).not.toBe("");
    }
  });
});

describe("livePollDelay", () => {
  const cases: [LiveView, number | null][] = [
    [{ kind: "waiting" }, 5000],
    [{ kind: "reconnecting", playbackUrl: MASTER }, 3000],
    [{ kind: "live", playbackUrl: MASTER, webrtcUrl: null }, 10_000],
    [{ kind: "ended", recording: null }, 10_000],
    [{ kind: "disabled" }, 30_000],
  ];

  it.each(cases)("polls %o after %s ms", (view, delay) => {
    expect(livePollDelay(view)).toBe(delay);
  });

  it("stops polling once the recording is there to switch to", () => {
    expect(livePollDelay({ kind: "ended", recording: { playbackId: "pb_rec1", token: null } })).toBeNull();
  });
});

describe("reconnectDelay", () => {
  it("doubles from one second", () => {
    expect([0, 1, 2, 3].map((attempt) => reconnectDelay(attempt))).toEqual([1000, 2000, 4000, 8000]);
  });

  it("never waits more than fifteen seconds", () => {
    expect(reconnectDelay(4)).toBe(15_000);
    expect(reconnectDelay(MAX_RECONNECT_ATTEMPTS)).toBe(15_000);
    expect(reconnectDelay(60)).toBe(15_000);
  });

  it("treats a negative attempt as the first", () => {
    expect(reconnectDelay(-1)).toBe(1000);
  });
});

describe("needsLiveReload", () => {
  it("loads the stream when it was not playing live before", () => {
    expect(needsLiveReload(null, false)).toBe(true);
    expect(needsLiveReload("waiting", false)).toBe(true);
    expect(needsLiveReload("reconnecting", false)).toBe(true);
    expect(needsLiveReload("ended", false)).toBe(true);
  });

  it("leaves a stream that is still live alone", () => {
    expect(needsLiveReload("live", false)).toBe(false);
  });

  it("reloads when a reconnect asks for it", () => {
    expect(needsLiveReload("live", true)).toBe(true);
  });
});

describe("shouldStartLive", () => {
  it("starts when the viewer was waiting for the stream", () => {
    expect(shouldStartLive({ previous: "waiting", autoplay: false, viewerWasPlaying: false })).toBe(true);
  });

  it("resumes after a drop only if the viewer was watching", () => {
    expect(shouldStartLive({ previous: "reconnecting", autoplay: false, viewerWasPlaying: true })).toBe(true);
    expect(shouldStartLive({ previous: "reconnecting", autoplay: false, viewerWasPlaying: false })).toBe(false);
  });

  it("follows autoplay when the page opens on a stream that is already live", () => {
    expect(shouldStartLive({ previous: null, autoplay: false, viewerWasPlaying: false })).toBe(false);
    expect(shouldStartLive({ previous: null, autoplay: true, viewerWasPlaying: false })).toBe(true);
  });
});

describe("liveEngineConfig", () => {
  it("tunes hls.js for Low-Latency HLS when the session is low latency", () => {
    expect(liveEngineConfig("low")).toEqual({
      lowLatencyMode: true,
      maxLiveSyncPlaybackRate: 1.25,
      backBufferLength: 4,
    });
  });

  it("keeps hls.js's live defaults otherwise", () => {
    expect(liveEngineConfig("standard")).toEqual({ lowLatencyMode: true, maxLiveSyncPlaybackRate: 1 });
    expect(liveEngineConfig(null)).toEqual({ lowLatencyMode: true, maxLiveSyncPlaybackRate: 1 });
  });
});

describe("a low-latency stream with WebRTC playback and a DVR window", () => {
  const metadata: LiveMetadata = {
    ...neverLive,
    liveStatus: "active",
    liveLatency: "low",
    playbackUrl: MASTER,
    webrtcUrl: WHEP,
  };
  const view = liveView(metadata);
  const lowLatency = { lowLatencyMode: true, maxLiveSyncPlaybackRate: 1.25, backBufferLength: 4 };

  it("plays over WebRTC first, with the Low-Latency HLS playlist kept as the fallback", () => {
    expect(view).toEqual({ kind: "live", playbackUrl: MASTER, webrtcUrl: WHEP });
    expect(liveTransport({ webrtcUrl: WHEP }, true)).toBe("webrtc");
  });

  it("falls back to Low-Latency HLS, not standard HLS, when WebRTC cannot play", () => {
    expect(liveTransport({ webrtcUrl: WHEP }, false)).toBe("hls");
    expect(liveHlsSource(MASTER, metadata.liveLatency)).toEqual({ src: MASTER, engine: { hlsJs: lowLatency } });
  });

  it("drops to Low-Latency HLS to seek back into the window, then resumes that far behind live", () => {
    // A 120 s window: the viewer picks 30 s on the bar, 90 s behind live.
    const behind = webrtcSeekBehind(120, 30);
    expect(behind).toBe(90);
    expect(liveHlsSource(MASTER, metadata.liveLatency).engine.hlsJs).toEqual(lowLatency);
    expect(hlsResumePosition({ start: 1000, end: 1120 }, behind)).toBe(1030);
    // Near the live edge there is nothing to go back to: WebRTC keeps playing.
    expect(webrtcSeekBehind(120, 119)).toBe(0);
  });

  it.each(["low", "standard"] as const)(
    "starts %s-latency HLS at the seek target after a seek back, whatever moves the playhead first",
    (latency) => {
      // Neither config picks a start of its own (hls.js's `startPosition`, `liveSyncDuration`,
      // `liveSyncDurationCount`): where playback starts is the resume's to set.
      const hlsJs: Record<string, unknown> = { ...liveHlsSource(MASTER, latency).engine.hlsJs };
      for (const option of ["startPosition", "liveSyncDuration", "liveSyncDurationCount"]) {
        expect(hlsJs).not.toHaveProperty(option);
      }

      // Home on the bar: the whole window back, into an HLS window of 42 s so far.
      const resume = new HlsResume(webrtcSeekBehind(120, 0));
      const window = { start: 0, end: 42 };
      expect(resume.next(window, 0, false)).toEqual({ kind: "seek", to: 4 });
      // hls.js joins at its live edge (`PART-HOLD-BACK` for low latency, three segments otherwise).
      expect(resume.next(window, latency === "low" ? 41.5 : 36, true)).toEqual({ kind: "seek", to: 4 });
      expect(resume.next(window, 4, false)).toEqual({ kind: "wait" });
      expect(resume.next(window, 4.2, true)).toEqual({ kind: "done" });
    },
  );

  it("plays a standard-latency stream's fallback with hls.js's live defaults", () => {
    expect(liveHlsSource(MASTER, "standard").engine.hlsJs).toEqual({
      lowLatencyMode: true,
      maxLiveSyncPlaybackRate: 1,
    });
    expect(liveTransport({ webrtcUrl: null }, true)).toBe("hls");
  });
});
