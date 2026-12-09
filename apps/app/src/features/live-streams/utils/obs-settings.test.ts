import { describe, expect, it } from "vitest";

import { obsSettings, obsSettingsText } from "#app/features/live-streams/utils/obs-settings";

const SERVER = "rtmp://live.example.com:1935/live";
const KEY = "ls_V1StGXR8Z5jdHi6BmyT2a?pass=ls_V1StGXR8Z5jdHi6BmyT2a_Q7xWm2Lp9RtYc4Vn8Bk3Hs6Jd1Fg5Za0";

describe("obsSettings", () => {
  it("lists what OBS needs: server, key, 2 s keyframes and the recommended bitrate", () => {
    const settings = Object.fromEntries(
      obsSettings({ server: SERVER, obsStreamKey: KEY }).map((s) => [s.label, s.value]),
    );

    expect(settings).toMatchObject({
      Service: "Custom...",
      Server: SERVER,
      "Stream Key": KEY,
      "Rate control": "CBR",
      "Keyframe interval": "2 s",
      Bitrate: "6000 kbps for 1080p30, 4500 kbps for 720p60, 3000 kbps for 720p30",
    });
  });

  it("never repeats a key that is no longer on screen", () => {
    const text = obsSettingsText({ server: SERVER, obsStreamKey: null });

    expect(text).toContain("Stream Key: <the stream key you saved>");
    expect(text).not.toContain("pass=");
  });
});

describe("obsSettingsText", () => {
  it("writes one `Label: value` line per setting", () => {
    const lines = obsSettingsText({ server: SERVER, obsStreamKey: KEY }).split("\n");

    expect(lines[0]).toBe("Service: Custom...");
    expect(lines[1]).toBe(`Server: ${SERVER}`);
    expect(lines[2]).toBe(`Stream Key: ${KEY}`);
    expect(lines).toContain("Keyframe interval: 2 s");
  });
});
