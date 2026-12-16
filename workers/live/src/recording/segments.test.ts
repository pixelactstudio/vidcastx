import { describe, expect, it } from "vitest";

import { SEGMENT_START_SLACK_MS, segmentStart, sessionSegments, streamRecordingDir } from "./segments";

const at = (iso: string) => new Date(iso);

describe("segmentStart", () => {
  it("reads MediaMTX's %Y-%m-%d_%H-%M-%S-%f file name as UTC, to the millisecond", () => {
    expect(segmentStart("2026-12-09_14-03-05-123456.mp4")).toEqual(at("2026-12-09T14:03:05.123Z"));
  });

  it("is null for anything that is not a segment", () => {
    for (const name of ["index.m3u8", "2026-12-09_14-03-05.mp4", "2026-12-09_14-03-05-123456.mp4.tmp", "notes"]) {
      expect(segmentStart(name)).toBeNull();
    }
  });
});

describe("sessionSegments", () => {
  const segment = (iso: string) => ({ file: `/r/live/ls_1/${iso}.mp4`, startedAt: at(iso) });
  const startedAt = at("2026-12-09T10:00:00.000Z");
  const endedAt = at("2026-12-09T11:00:00.000Z");

  it("keeps the segments begun while the session was open, including after a reconnect", () => {
    const first = segment("2026-12-09T10:00:00.400Z");
    const afterDrop = segment("2026-12-09T10:20:31.000Z");
    expect(sessionSegments([first, afterDrop], startedAt, endedAt)).toEqual([first, afterDrop]);
  });

  it("allows a first segment begun a little before the session opened (the online hook lags)", () => {
    const early = segment(new Date(startedAt.getTime() - SEGMENT_START_SLACK_MS).toISOString());
    const tooEarly = segment(new Date(startedAt.getTime() - SEGMENT_START_SLACK_MS - 1).toISOString());
    expect(sessionSegments([tooEarly, early], startedAt, endedAt)).toEqual([early]);
  });

  it("leaves segments of the next session (begun at or after the end) alone", () => {
    const last = segment("2026-12-09T10:59:59.999Z");
    const next = segment("2026-12-09T11:00:00.000Z");
    expect(sessionSegments([last, next], startedAt, endedAt)).toEqual([last]);
  });
});

describe("streamRecordingDir", () => {
  it("is MediaMTX's %path under the recordings folder", () => {
    expect(streamRecordingDir("/var/lib/vidcastx-recordings", "ls_1")).toBe("/var/lib/vidcastx-recordings/live/ls_1");
  });
});
