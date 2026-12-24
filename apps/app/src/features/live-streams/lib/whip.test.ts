import { describe, expect, it } from "vitest";

import { preferH264, resolveSessionUrl } from "#app/features/live-streams/lib/whip";

const codec = (mimeType: string, sdpFmtpLine?: string): RTCRtpCodec => ({ mimeType, clockRate: 90_000, sdpFmtpLine });

describe("preferH264", () => {
  it("moves every H.264 profile first, keeping the browser's order otherwise", () => {
    const codecs = [
      codec("video/VP8"),
      codec("video/rtx"),
      codec("video/H264", "profile-level-id=42e01f"),
      codec("video/VP9"),
      codec("video/h264", "profile-level-id=640c1f"),
    ];

    expect(preferH264(codecs).map((c) => `${c.mimeType} ${c.sdpFmtpLine ?? ""}`.trim())).toEqual([
      "video/H264 profile-level-id=42e01f",
      "video/h264 profile-level-id=640c1f",
      "video/VP8",
      "video/rtx",
      "video/VP9",
    ]);
  });

  it("leaves a browser without H.264 as it is", () => {
    const codecs = [codec("video/VP8"), codec("video/VP9")];
    expect(preferH264(codecs)).toEqual(codecs);
  });
});

describe("resolveSessionUrl", () => {
  const whipUrl = "https://live.example.com:8889/live/ls_V1StGXR8Z5jdHi6BmyT2a/whip";

  it("resolves MediaMTX's relative Location against the WHIP URL", () => {
    expect(resolveSessionUrl("/live/ls_V1StGXR8Z5jdHi6BmyT2a/whip/1b2c", whipUrl)).toBe(
      "https://live.example.com:8889/live/ls_V1StGXR8Z5jdHi6BmyT2a/whip/1b2c",
    );
  });

  it("keeps an absolute Location, and is null without one", () => {
    expect(resolveSessionUrl("https://edge.example.com/s/1", whipUrl)).toBe("https://edge.example.com/s/1");
    expect(resolveSessionUrl(null, whipUrl)).toBeNull();
    expect(resolveSessionUrl("", whipUrl)).toBeNull();
  });
});
