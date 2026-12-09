import { describe, expect, it } from "vitest";

import type { LiveStreamSettings } from "./live-stream-schema";
import {
  DEFAULT_LIVE_STREAM_FORM,
  formFromStream,
  LOW_LATENCY_CAPTIONS_ERROR,
  liveStreamFormSchema,
  toCreateBody,
  toUpdateBody,
} from "./live-stream-schema";

const STREAM: LiveStreamSettings = {
  name: "Town hall",
  folderId: null,
  visibility: "private",
  mode: "standard",
  latency: "standard",
  reconnectWindowSeconds: 60,
  dvrWindowSeconds: 0,
  recordingEnabled: true,
  liveCaptions: false,
  liveCaptionsLanguage: "en",
  webrtcPlayback: false,
  externalId: null,
  passthrough: null,
};

describe("liveStreamFormSchema", () => {
  const schema = liveStreamFormSchema(14_400);

  it("takes the defaults with a name", () => {
    expect(schema.safeParse({ ...DEFAULT_LIVE_STREAM_FORM, name: "Panel" }).success).toBe(true);
  });

  it("refuses live captions with low latency, on the captions field", () => {
    const result = schema.safeParse({ ...DEFAULT_LIVE_STREAM_FORM, name: "Panel", latency: "low", liveCaptions: true });
    expect(result.success).toBe(false);
    expect(result.error?.issues).toEqual([
      expect.objectContaining({ path: ["liveCaptions"], message: LOW_LATENCY_CAPTIONS_ERROR }),
    ]);
  });
});

describe("toCreateBody", () => {
  it("trims the name, converts the DVR window and leaves empty extras out", () => {
    expect(toCreateBody({ ...DEFAULT_LIVE_STREAM_FORM, name: "  Panel ", dvrWindowMinutes: 30 })).toEqual({
      name: "Panel",
      folderId: null,
      visibility: "private",
      mode: "standard",
      latency: "standard",
      reconnectWindowSeconds: 60,
      dvrWindowSeconds: 1800,
      recordingEnabled: true,
      liveCaptions: false,
      webrtcPlayback: false,
    });
  });

  it("sends the caption language only with captions on, and the developer fields when filled in", () => {
    expect(
      toCreateBody({
        ...DEFAULT_LIVE_STREAM_FORM,
        name: "Panel",
        liveCaptions: true,
        liveCaptionsLanguage: "fr",
        externalId: " ev_1 ",
        passthrough: "raw",
      }),
    ).toMatchObject({ liveCaptions: true, liveCaptionsLanguage: "fr", externalId: "ev_1", passthrough: "raw" });
  });
});

describe("toUpdateBody", () => {
  it("is empty when nothing changed", () => {
    expect(toUpdateBody(STREAM, formFromStream(STREAM))).toEqual({});
  });

  it("sends only what changed", () => {
    expect(
      toUpdateBody(STREAM, { ...formFromStream(STREAM), latency: "low", webrtcPlayback: true, dvrWindowMinutes: 10 }),
    ).toEqual({ latency: "low", webrtcPlayback: true, dvrWindowSeconds: 600 });
  });

  it("keeps a DVR window of odd seconds that the form did not touch", () => {
    const stream = { ...STREAM, dvrWindowSeconds: 90 };
    expect(toUpdateBody(stream, formFromStream(stream))).toEqual({});
  });

  it("clears the developer fields with null", () => {
    const stream = { ...STREAM, externalId: "ev_1", passthrough: "raw" };
    expect(toUpdateBody(stream, { ...formFromStream(stream), externalId: "", passthrough: "" })).toEqual({
      externalId: null,
      passthrough: null,
    });
  });

  it("turns captions on with their language", () => {
    expect(
      toUpdateBody(STREAM, { ...formFromStream(STREAM), liveCaptions: true, liveCaptionsLanguage: "de" }),
    ).toEqual({ liveCaptions: true, liveCaptionsLanguage: "de" });
  });
});
