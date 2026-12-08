import { signPlaybackToken, verifyPlaybackToken } from "@server/modules/v1/playback/token";
import { describe, expect, it } from "bun:test";

describe("playback tokens", () => {
  it("verifies a fresh token for its own playback ID", async () => {
    const { token, expiresAt } = await signPlaybackToken("pb_abc", 3600);
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now() + 3500 * 1000);
    expect(await verifyPlaybackToken(token, "pb_abc")).toBe(true);
  });

  it("rejects a token minted for another playback ID", async () => {
    const { token } = await signPlaybackToken("pb_other", 3600);
    expect(await verifyPlaybackToken(token, "pb_abc")).toBe(false);
  });

  it("rejects an expired token", async () => {
    const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000);
    const { token } = await signPlaybackToken("pb_abc", 3600, twoHoursAgo);
    expect(await verifyPlaybackToken(token, "pb_abc")).toBe(false);
  });

  it("rejects garbage and tampered tokens", async () => {
    const { token } = await signPlaybackToken("pb_abc", 3600);
    expect(await verifyPlaybackToken("not-a-jwt", "pb_abc")).toBe(false);
    expect(await verifyPlaybackToken(`${token.slice(0, -2)}xx`, "pb_abc")).toBe(false);
  });
});
