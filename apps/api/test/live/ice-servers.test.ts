import { createHmac } from "node:crypto";
import { iceServersFor, isIceServerUrl, parseIceServerUrls } from "@server/live/ice-servers";
import { describe, expect, it } from "vitest";

describe("parseIceServerUrls", () => {
  it("splits on commas and drops blanks", () => {
    expect(parseIceServerUrls(undefined)).toEqual([]);
    expect(parseIceServerUrls(" turn:a:3478 , ,turns:a:5349")).toEqual(["turn:a:3478", "turns:a:5349"]);
  });

  it("accepts STUN and TURN URLs only", () => {
    expect(isIceServerUrl("stun:stun.example.com:3478")).toBe(true);
    expect(isIceServerUrl("turn:turn.example.com:3478?transport=udp")).toBe(true);
    expect(isIceServerUrl("turns:turn.example.com:5349")).toBe(true);
    expect(isIceServerUrl("https://turn.example.com")).toBe(false);
    expect(isIceServerUrl("turn: spaced")).toBe(false);
  });
});

describe("iceServersFor", () => {
  const now = new Date("2026-12-09T12:00:00Z");

  it("is empty without URLs", () => {
    expect(iceServersFor({ urls: [], secret: "s".repeat(20) }, "ls_x", 60, now)).toEqual([]);
  });

  it("lists the URLs without credentials when there is no secret", () => {
    expect(iceServersFor({ urls: ["stun:a:3478"], secret: undefined }, "ls_x", 60, now)).toEqual([
      { urls: ["stun:a:3478"] },
    ]);
  });

  it("mints coturn REST credentials that expire", () => {
    const [server] = iceServersFor({ urls: ["turn:a:3478"], secret: "coturn-secret-123" }, "ls_x", 3600, now);
    const expiry = now.getTime() / 1000 + 3600;
    expect(server?.username).toBe(`${String(expiry)}:ls_x`);
    expect(server?.credential).toBe(
      createHmac("sha1", "coturn-secret-123")
        .update(`${String(expiry)}:ls_x`)
        .digest("base64"),
    );
  });
});
