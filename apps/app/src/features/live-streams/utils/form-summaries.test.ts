import { describe, expect, it } from "vitest";

import {
  captionsSummary,
  deliverySummary,
  developerSummary,
  sessionsSummary,
} from "#app/features/live-streams/utils/form-summaries";
import { DEFAULT_LIVE_STREAM_FORM } from "#app/features/live-streams/validator/live-stream-schema";

describe("closed sections of the stream form", () => {
  it("say what a new stream starts with", () => {
    expect(deliverySummary(DEFAULT_LIVE_STREAM_FORM)).toBe("Standard mode, standard latency");
    expect(sessionsSummary(DEFAULT_LIVE_STREAM_FORM)).toBe("Recorded, 60 s to reconnect, no DVR");
    expect(captionsSummary(DEFAULT_LIVE_STREAM_FORM)).toBe("Off");
    expect(developerSummary(DEFAULT_LIVE_STREAM_FORM)).toBe("None");
  });

  it("say what was changed", () => {
    const form = {
      ...DEFAULT_LIVE_STREAM_FORM,
      mode: "passthrough" as const,
      latency: "low" as const,
      webrtcPlayback: true,
      recordingEnabled: false,
      dvrWindowMinutes: 120,
      liveCaptions: true,
      externalId: "event_1234",
    };

    expect(deliverySummary(form)).toBe("Passthrough mode, low latency, WebRTC");
    expect(sessionsSummary(form)).toBe("Not recorded, 60 s to reconnect, 120 min DVR");
    expect(captionsSummary(form)).toBe("On, English");
    expect(developerSummary(form)).toBe("event_1234");
    expect(developerSummary({ ...form, externalId: "", passthrough: "{}" })).toBe("Passthrough set");
  });
});
