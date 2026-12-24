import { describe, expect, it } from "vitest";

import { EMBED_PROTOCOL_VERSION, embedMessage, framingOrigin, parseEmbedCommand, TimeThrottle } from "./embed-bridge";

describe("embed postMessage protocol (MKT-02)", () => {
  it("wraps every event in a versioned envelope", () => {
    expect(embedMessage("timeupdate", { currentTime: 12.5, duration: 60 })).toEqual({
      source: "vidcastx",
      version: EMBED_PROTOCOL_VERSION,
      event: "timeupdate",
      data: { currentTime: 12.5, duration: 60 },
    });
    expect(embedMessage("ended")).toEqual({ source: "vidcastx", version: 1, event: "ended", data: {} });
  });

  it("accepts the commands it knows", () => {
    expect(parseEmbedCommand({ source: "vidcastx", command: "play" })).toEqual({ command: "play" });
    expect(parseEmbedCommand({ source: "vidcastx", command: "pause" })).toEqual({ command: "pause" });
    expect(parseEmbedCommand({ source: "vidcastx", command: "seek", value: 42 })).toEqual({
      command: "seek",
      value: 42,
    });
    expect(parseEmbedCommand({ source: "vidcastx", command: "setVolume", value: 0.5 })).toEqual({
      command: "setVolume",
      value: 0.5,
    });
    expect(parseEmbedCommand({ source: "vidcastx", command: "mute" })).toEqual({ command: "mute" });
    expect(parseEmbedCommand({ source: "vidcastx", command: "unmute" })).toEqual({ command: "unmute" });
    expect(parseEmbedCommand({ source: "vidcastx", command: "setPlaybackRate", value: 2 })).toEqual({
      command: "setPlaybackRate",
      value: 2,
    });
    expect(parseEmbedCommand({ source: "vidcastx", command: "getState" })).toEqual({ command: "getState" });
  });

  it("also takes a JSON string, as some page builders send", () => {
    expect(parseEmbedCommand(JSON.stringify({ source: "vidcastx", command: "seek", value: 3 }))).toEqual({
      command: "seek",
      value: 3,
    });
  });

  it("ignores other senders, unknown commands and bad values", () => {
    expect(parseEmbedCommand({ command: "play" })).toBeNull();
    expect(parseEmbedCommand({ source: "other", command: "play" })).toBeNull();
    expect(parseEmbedCommand({ source: "vidcastx", command: "delete" })).toBeNull();
    expect(parseEmbedCommand({ source: "vidcastx", command: "seek", value: -1 })).toBeNull();
    expect(parseEmbedCommand({ source: "vidcastx", command: "seek", value: "10" })).toBeNull();
    expect(parseEmbedCommand({ source: "vidcastx", command: "setVolume", value: 2 })).toBeNull();
    expect(parseEmbedCommand({ source: "vidcastx", command: "setPlaybackRate", value: 0 })).toBeNull();
    expect(parseEmbedCommand("not json")).toBeNull();
    expect(parseEmbedCommand(null)).toBeNull();
  });
});

describe("TimeThrottle", () => {
  it("lets one timeupdate through per interval", () => {
    const throttle = new TimeThrottle(250);
    expect(throttle.take(1000)).toBe(true);
    expect(throttle.take(1100)).toBe(false);
    expect(throttle.take(1250)).toBe(true);
    expect(throttle.take(1499)).toBe(false);
  });
});

describe("framingOrigin", () => {
  it("prefers the ancestor origin, then the referrer's origin", () => {
    expect(framingOrigin(["https://blog.example"], "https://other.example/post")).toBe("https://blog.example");
    expect(framingOrigin(undefined, "https://blog.example/posts/1?x=1")).toBe("https://blog.example");
    expect(framingOrigin([], "https://blog.example/")).toBe("https://blog.example");
  });

  it("is unknown without either, or for opaque origins", () => {
    expect(framingOrigin(undefined, "")).toBeNull();
    expect(framingOrigin(["null"], "")).toBeNull();
    expect(framingOrigin(undefined, "not a url")).toBeNull();
    expect(framingOrigin(undefined, "data:text/html,hi")).toBeNull();
  });
});
