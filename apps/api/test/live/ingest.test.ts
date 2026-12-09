import { ingestEndpoints, livePath, liveStreamIdFromPath, publishSettings, whipUrl } from "@server/live/ingest";
import { describe, expect, it } from "vitest";

const STREAM_ID = "ls_V1StGXR8Z5jdHi6BmyT2a";
const STREAM_KEY = `${STREAM_ID}_${"Ab3".repeat(10)}Zz`;
const SERVERS = { rtmp: "rtmp://live.example.com:1935", rtmps: null, srt: "srt://live.example.com:8890" };

describe("MediaMTX paths", () => {
  it("publish a stream to live/<id>", () => {
    expect(livePath(STREAM_ID)).toBe("live/ls_V1StGXR8Z5jdHi6BmyT2a");
  });

  it("read the stream ID back from a live path only", () => {
    expect(liveStreamIdFromPath("live/ls_V1StGXR8Z5jdHi6BmyT2a")).toBe(STREAM_ID);
    expect(liveStreamIdFromPath("ls_V1StGXR8Z5jdHi6BmyT2a")).toBeNull();
    expect(liveStreamIdFromPath("other/ls_V1StGXR8Z5jdHi6BmyT2a")).toBeNull();
    expect(liveStreamIdFromPath("live/ls_short")).toBeNull();
    // A whole stream key in the path (the secret in a path) is never a valid live path.
    expect(liveStreamIdFromPath(`live/${STREAM_KEY}`)).toBeNull();
    expect(liveStreamIdFromPath("live/ls_V1StGXR8Z5jdHi6BmyT2a/extra")).toBeNull();
  });
});

describe("ingest endpoints", () => {
  it("are the RTMP app URL (OBS's server) and the SRT address, without RTMPS by default", () => {
    expect(ingestEndpoints(SERVERS)).toEqual({
      rtmpUrl: "rtmp://live.example.com:1935/live",
      rtmpsUrl: null,
      srtUrl: "srt://live.example.com:8890",
    });
  });

  it("include RTMPS once it is configured", () => {
    expect(ingestEndpoints({ ...SERVERS, rtmps: "rtmps://live.example.com:1936" }).rtmpsUrl).toBe(
      "rtmps://live.example.com:1936/live",
    );
  });
});

describe("publish settings", () => {
  const settings = publishSettings(SERVERS, STREAM_ID, STREAM_KEY);

  it("give OBS the stream ID with the key as the password", () => {
    expect(settings.obsStreamKey).toBe(`ls_V1StGXR8Z5jdHi6BmyT2a?pass=${STREAM_KEY}`);
  });

  it("join OBS's server and stream key into the RTMP URL FFmpeg uses", () => {
    const obsUrl = `${ingestEndpoints(SERVERS).rtmpUrl}/${settings.obsStreamKey}`;
    expect(settings.rtmpPublishUrl).toBe(
      `rtmp://live.example.com:1935/live/ls_V1StGXR8Z5jdHi6BmyT2a?pass=${STREAM_KEY}`,
    );
    expect(obsUrl).toBe(settings.rtmpPublishUrl);
    expect(new URL(settings.rtmpPublishUrl).pathname).toBe("/live/ls_V1StGXR8Z5jdHi6BmyT2a");
  });

  it("give SRT MediaMTX's publish:path:user:pass stream ID with an empty user", () => {
    expect(settings.srtPublishUrl).toBe(
      `srt://live.example.com:8890?streamid=publish:live/ls_V1StGXR8Z5jdHi6BmyT2a::${STREAM_KEY}`,
    );
  });

  it("offer RTMPS only when it is configured", () => {
    expect(settings.rtmpsPublishUrl).toBeNull();
    const withRtmps = publishSettings({ ...SERVERS, rtmps: "rtmps://live.example.com:1936" }, STREAM_ID, STREAM_KEY);
    expect(withRtmps.rtmpsPublishUrl).toBe(
      `rtmps://live.example.com:1936/live/ls_V1StGXR8Z5jdHi6BmyT2a?pass=${STREAM_KEY}`,
    );
  });
});

describe("whipUrl", () => {
  it("is the stream's path on the WebRTC server, with /whip", () => {
    expect(whipUrl("https://live.example.com:8889", STREAM_ID)).toBe(
      `https://live.example.com:8889/live/${STREAM_ID}/whip`,
    );
  });
});
